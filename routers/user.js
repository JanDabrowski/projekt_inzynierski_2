const User = require("../db").User
const express = require("express")
const router = express.Router()
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const { authenticateToken, generateToken } = require("../middleware/jwt")

const saltRounds = 10;

router.get("/login", (req, res, next) => {
    res.render('login', { error: req.query.error });
})

router.post("/login", (req, res, next) => {
    User.findOne({
        username: req.body.username
    }).then(user => {
        if (user) {
            bcrypt.compare(req.body.password, user.hash_password, (err, result) => {
                if (result) {
                    const token = generateToken(user)
                    res.cookie('authcookie', token, { httpOnly: true, secure: true, sameSite: 'strict' })
                    res.redirect('/')
                } else {
                    res.status(401).render('login', { error: 'Nieprawidłowa nazwa użytkownika lub hasło.' })
                }
            })
        } else {
            res.status(401).render('login', { error: 'Nieprawidłowa nazwa użytkownika lub hasło.' })
        }
    }).catch(err => {
        res.status(500).render('login', { error: 'Wystąpił błąd serwera. Spróbuj ponownie.' })
    })
})
router.get("/logout", authenticateToken, (req, res, next) => {
    res.clearCookie('authcookie')
    res.redirect('/login')
})

router.get("/reg", authenticateToken, (req, res, next) => {
    res.render("reg")
})

router.post("/reg", authenticateToken, (req, res, next) => {
    User.create({
        name: req.body.name,
        username: req.body.username,
        password: req.body.password

    }).then(user =>
        res.send(user)
    ).catch(err =>
        res.send(err))
})

if (process.env.NODE_ENV === 'development') {
    User.findOne({
        username: 'admin'
    }).then(user => {
        console.log('Admin juz istnieje')
    }).catch(err => {
        createAdmin()
    })
}

function createAdmin() {
    const username = 'admin'
    const userPassword = 'admin'
    bcrypt.genSalt(saltRounds, (err, salt) => {
        if (err) {
            return;
        }
        bcrypt.hash(userPassword, salt, (err, hash) => {
            if (err) {
                return;
            }

            User.create({
                username: username,
                email: 'r.j.dabrowski@outlook.com',
                hash_password: hash,
                role: 'admin',
                created_at: Date.now(),
                updated_at: Date.now(),
                organization: 'firma1',
                ver_code: null,
                is_verified: false,
                meta: {
                    first_name: "Jan",
                    last_name: "Kowalski",
                    phone: "123456789",
                    address: "ul. Testowa 1",
                    city: "Warszawa",
                    state: "Mazowieckie",
                    zip: "00-001",
                    country: "Polska",
                    agreement_start_date: Date.now(),
                    agreement_end_date: Date.now() + 365 * 24 * 60 * 60 * 1000,
                    agreement_status: 'active',
                    agreement_type: 'full',
                    agreement_file: null,
                }
            })
            console.log('Administrator został utworzony. Login: ' + username + ', haslo: ' + userPassword)
        });
    });

}
module.exports = router