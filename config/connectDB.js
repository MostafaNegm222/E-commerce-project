const mongoose = require("mongoose")
const chalk = require('chalk')
const connectDB = async () => {
    try {
        // Fail fast and say why: server selection defaults to 30s, which outlives
        // a serverless request and hides the real connection error behind a
        // "buffering timed out" message.
        const con = await mongoose.connect(process.env.PRODUCTION_DATABASE_LINK, {
            serverSelectionTimeoutMS: 8000,
            connectTimeoutMS: 8000,
        })
        console.log(chalk.bgBlue(`Database is connected successfully at ${con.connection.name}`));
    } catch (error) {
        console.log(`DatabaseError : ${error && error.message ? error.message : error}`);
    }
    
}

module.exports = connectDB
