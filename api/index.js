const app = require("../app")
const connectDB = require("../config/connectDB")

// Serverless entry point: connect lazily and reuse the same promise, so a
// request never races the database connection and a cold start pays for it once.
let connection
const ensureDb = () => {
    if (!connection) connection = connectDB()
    return connection
}

if (process.env.NODE_ENV !== 'PRODUCTION') {
    const chalk = require('chalk')
    const port = process.env.PORT || 5000
    ensureDb()
    app.listen(port , () => {
        console.log(chalk.bgGreen(`server is running at port ${port}`));
    })
}

module.exports = async (req, res) => {
    await ensureDb()
    return app(req, res)
}
