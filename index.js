const express = require("express")
const hbs = require('hbs')
const path = require('path')
const mongoose = require('mongoose')
const cookieParser = require('cookie-parser')
const bodyParser = require('body-parser')
const jwt = require('jsonwebtoken')
const bcrypt = require('bcrypt')
const https = require('https')
const fs = require('fs')

const config = require('./config')
const db = require('./db')

const userRouter = require("./routers/user")
const adminRouter = require("./routers/admin")
const plannerRouter = require("./routers/planner")

const { authenticateToken } = require("./middleware/jwt")

const app = express()

let httpsServer
if (process.env.NODE_ENV == 'production') {
    httpsServer = https.createServer({
        key: fs.readFileSync(path.join(__dirname, 'ssl', 'dyspoflex.pl.key.txt')),
        cert: fs.readFileSync(path.join(__dirname, 'ssl', 'dyspoflex.pl.certificate.pem')),
        ca: fs.readFileSync(path.join(__dirname, 'ssl', 'dyspoflex.pl.intermediate.pem'))
    }, app);
}

app.set("view engine", "hbs")
app.set("views", path.join(__dirname, "views"))
app.use(express.static("public"))
app.use(cookieParser());
app.use(bodyParser.urlencoded({ extended: false }));
hbs.registerPartials(path.join(__dirname, 'views', 'partials'))

app.use("/", userRouter)
app.use("/", adminRouter)
app.use("/", plannerRouter)

app.get('/', authenticateToken, (req, res) => {
    res.render('index', {
        title: 'Strona główna',
        icon: '/images/dyspoflex-ico.svg',
        user: req.user,
        admin: req.user.role === 'admin'
    })
})

app.use(authenticateToken, (req, res, next) => {
    res.status(404).render('404', {
        title: 'Strona nie znaleziona',
        icon: '/images/dyspoflex-ico.svg',
        user: req.user,
        admin: req.user.role === 'admin'
    })
})

db.connectDB().then(() => {
    if (process.env.NODE_ENV == 'production') {
        httpsServer.listen(config.app_port, () => {
            console.log("Serwer nasłuchuje na porcie " + config.app_port)
        })
    } else {
        app.listen(config.app_port, () => {
            console.log("Serwer nasłuchuje na porcie " + config.app_port)
        })
    }
})