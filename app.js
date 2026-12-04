require('dotenv').config()
const express = require("express")
const dnsProbe = require("dns")
const netProbe = require("net")
const morgan = require('morgan')
const cors = require('cors')
const helmet = require('helmet')
const limiter = require('express-rate-limit')
const globalError = require('./middlewares/globalError')
const authRouter = require("./Features/auth/auth.route")
const usersRouter = require("./Features/users/users.route")
const productRouter = require("./Features/products/product.route")
const categoryRouter = require("./Features/category/category.route")
const cartRouter = require("./Features/cart/cart.route")
const orderRouter = require("./Features/order/order.route")

const orderController = require('./Features/order/order.controller');
const app = express()
app.set("query parser" , "extended")
app.set("trust proxy" , 1)

const appLimiter = limiter.rateLimit({
    limit : 100 ,
    windowMs : 15 * 60 * 1000
})

const authLimiter = limiter.rateLimit({
    windowMs : 3 * 60 * 1000 ,
    limit : 5
})

app.post(
  '/webhook-checkout',
  express.raw({ type: 'application/json' }),
  orderController.webhookCheckout
);

app.use(express.json())
app.use(cors({
    origin : "*"
}))
app.use(morgan("dev"))
app.use(helmet())
app.use(appLimiter)
app.use("/auth",authLimiter)

app.get("/" , (req,res) => {
    res.status(200).json({
        success : true ,
        message : `Welcome to server`
    })
})


// --- TEMPORARY connection diagnostics (remove once the Atlas issue is settled) ---
// Reports host names and error strings only. Never returns credentials.
const diagClean = (e) => `${(e && e.code) || ""} ${(e && e.message) || e || ""}`.trim().slice(0, 300)

const diagUri = (uri) => {
    if (!uri) return { present: false }
    const out = { present: true, length: uri.length }
    const m = /^(mongodb(?:\+srv)?):\/\//.exec(uri)
    out.scheme = m ? m[1] : "unknown"
    const afterScheme = m ? uri.slice(m[0].length) : uri
    const at = afterScheme.lastIndexOf("@")
    out.hasAuth = at >= 0
    const authority = (at >= 0 ? afterScheme.slice(at + 1) : afterScheme).split("/")[0].split("?")[0]
    out.hosts = authority.split(",").map((h) => h.trim()).filter(Boolean)
    out.hostNames = out.hosts.map((h) => h.split(":")[0])
    out.ports = out.hosts.map((h) => (h.split(":")[1] ? Number(h.split(":")[1]) : 27017))
    out.srv = out.scheme === "mongodb+srv"
    const q = uri.split("?")[1]
    out.queryKeys = q ? q.split("&").map((part) => part.split("=")[0]) : []
    return out
}

const diagTcp = (host, port, timeout) => new Promise((resolve) => {
    const started = Date.now()
    const socket = new netProbe.Socket()
    let settled = false
    const finish = (result) => {
        if (settled) return
        settled = true
        socket.destroy()
        resolve({ host, port, ms: Date.now() - started, ...result })
    }
    socket.setTimeout(timeout)
    socket.once("connect", () => finish({ ok: true }))
    socket.once("timeout", () => finish({ ok: false, error: `timed out after ${timeout}ms` }))
    socket.once("error", (e) => finish({ ok: false, error: diagClean(e) }))
    try { socket.connect(port, host) } catch (e) { finish({ ok: false, error: diagClean(e) }) }
})

const diagLookup = (host) => new Promise((resolve) => {
    dnsProbe.lookup(host, { all: true }, (err, addresses) => {
        if (err) return resolve({ host, ok: false, error: diagClean(err) })
        resolve({ host, ok: true, addresses: (addresses || []).map((a) => `${a.address}/${a.family}`).slice(0, 6) })
    })
})

const diagSrv = (name) => new Promise((resolve) => {
    dnsProbe.resolveSrv(name, (err, records) => {
        if (err) return resolve({ name, ok: false, error: diagClean(err) })
        resolve({ name, ok: true, records: (records || []).map((r) => `${r.name}:${r.port}`).slice(0, 6) })
    })
})

app.get("/__diag", async (req, res) => {
    const started = Date.now()
    const uri = process.env.PRODUCTION_DATABASE_LINK
    const info = diagUri(uri)
    const names = info.hostNames || []
    const [dnsResult, tcpResult] = await Promise.all([
        Promise.all(names.map((h) => diagLookup(h))),
        Promise.all((info.hosts || []).map((h, i) => diagTcp(names[i], info.ports[i], 3000)))
    ])
    const srv = info.srv && names[0] ? await diagSrv(`_mongodb._tcp.${names[0]}`) : null
    res.status(200).json({
        tookMs: Date.now() - started,
        runtime: {
            node: process.version,
            region: process.env.VERCEL_REGION || null,
            vercelEnv: process.env.VERCEL_ENV || null,
            nodeEnv: process.env.NODE_ENV || null
        },
        envPresent: {
            PRODUCTION_DATABASE_LINK: Boolean(uri),
            MONGODB_URI: Boolean(process.env.MONGODB_URI),
            DATABASE_URL: Boolean(process.env.DATABASE_URL),
            SECRET_KEY: Boolean(process.env.SECRET_KEY),
            SALT_ROUND: Boolean(process.env.SALT_ROUND),
            STRIPE_SECRET_KEY: Boolean(process.env.STRIPE_SECRET_KEY)
        },
        uri: info,
        srv,
        dns: dnsResult,
        tcp: tcpResult,
        mongooseReadyState: require("mongoose").connection.readyState
    })
})

app.get("/__diag/driver", async (req, res) => {
    const started = Date.now()
    let conn
    try {
        conn = await require("mongoose").createConnection(process.env.PRODUCTION_DATABASE_LINK, {
            serverSelectionTimeoutMS: 5000,
            connectTimeoutMS: 5000,
            socketTimeoutMS: 5000,
            maxPoolSize: 1
        }).asPromise()
        const ping = await conn.db.admin().command({ ping: 1 }).then(() => "ok").catch((e) => diagClean(e))
        await conn.close().catch(() => {})
        res.status(200).json({ ok: true, ms: Date.now() - started, ping })
    } catch (e) {
        if (conn) await conn.close().catch(() => {})
        res.status(200).json({ ok: false, ms: Date.now() - started, name: e && e.name, error: diagClean(e) })
    }
})


app.get("/__diag/connect", async (req, res) => {
    const mongoose = require("mongoose")
    const started = Date.now()
    const logs = []
    const origLog = console.log
    const origError = console.error
    console.log = (...args) => { logs.push(args.map(String).join(" ")); origLog(...args) }
    console.error = (...args) => { logs.push("ERR " + args.map(String).join(" ")); origError(...args) }
    let thrown = null
    try {
        await mongoose.connect(process.env.PRODUCTION_DATABASE_LINK, { serverSelectionTimeoutMS: 8000, connectTimeoutMS: 8000 })
    } catch (e) {
        thrown = { name: e && e.name, message: diagClean(e), stack: String((e && e.stack) || "").split("\n").slice(0, 6) }
    } finally {
        console.log = origLog
        console.error = origError
    }
    res.status(200).json({ ms: Date.now() - started, readyState: mongoose.connection.readyState, thrown, logs })
})

app.use('/auth',authRouter)
app.use('/users',usersRouter)
app.use('/products',productRouter)
app.use('/category',categoryRouter)
app.use('/cart',cartRouter)
app.use('/order',orderRouter)

app.use((req,res) => {
    res.status(404).json({
        success : false ,
        message : `404 Page not found`
    })
})

app.use(globalError)

module.exports = app
