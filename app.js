require('dotenv').config()
const express = require("express")
const morgan = require('morgan')
const cors = require('cors')
const helmet = require('helmet')
const limiter = require('express-rate-limit')
const {setServers} = require("dns/promises")
const globalError = require('./middlewares/globalError')
const authRouter = require("./Features/auth/auth.route")
const usersRouter = require("./Features/users/users.route")
const productRouter = require("./Features/products/product.route")
const categoryRouter = require("./Features/category/category.route")
const cartRouter = require("./Features/cart/cart.route")
const orderRouter = require("./Features/order/order.route")

const orderController = require('./Features/order/order.controller');
setServers(['8.8.8.8','8.8.4.4'])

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
