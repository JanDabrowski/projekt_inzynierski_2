const User = require("../db").User
const mongoose = require('mongoose')
const express = require("express")
const router = express.Router()
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const { authenticateToken, generateToken, getCookieOptions } = require("../middleware/jwt")
const mail = require("../middleware/email")

const saltRounds = 10;

router.get("/login", (req, res, next) => {
    res.render('login', {
        error: req.query.error,
        title: 'Logowanie',
        icon: '/images/dyspoflex-ico.svg'
    });
})

router.post("/login", (req, res, next) => {
    User.findOne({
        username: req.body.username
    }).then(user => {
        if (user) {
            console.log(user.hash_password)
            bcrypt.compare(req.body.password, user.hash_password, (err, result) => {
                console.log(result)
                if (result) {
                    const token = generateToken(user)
                    res.cookie('authcookie', token, getCookieOptions(req))
                    res.redirect('/')
                } else {
                    res.status(401).render('login', {
                        error: 'Nieprawidłowa nazwa użytkownika lub hasło.',
                        title: 'Logowanie',
                        icon: '/images/dyspoflex-ico.svg'
                    })
                }
            })
        } else {
            res.status(401).render('login', {
                error: 'Nieprawidłowa nazwa użytkownika lub hasło.',
                title: 'Logowanie',
                icon: '/images/dyspoflex-ico.svg'
            })
        }
    }).catch(err => {
        res.status(500).render('login', {
            error: 'Wystąpił błąd serwera. Spróbuj ponownie.',
            title: 'Logowanie',
            icon: '/images/dyspoflex-ico.svg'
        })
    })
})
router.get("/logout", authenticateToken, (req, res, next) => {
    res.clearCookie('authcookie')
    res.redirect('/login')
})

router.get("/reg", authenticateToken, (req, res, next) => {
    res.render("reg",
        {
            title: 'Rejestracja',
            icon: '/images/dyspoflex-ico.svg'
        })
})

router.post("/reg", authenticateToken, async (req, res, next) => {
    const crypto = require('crypto');
    const username = req.body.email;
    const existingUser = await User.findOne({ username: username });
    if (existingUser) {
        return res.status(400).render('reg', {
            title: 'Rejestracja',
            icon: '/images/dyspoflex-ico.svg',
            error: 'Użytkownik o podanym adresie e-mail już istnieje.'
        })
    }
    try {
        let verCode;
        let isUnique = false;
        while (!isUnique) {
            verCode = jwt.sign(
                { email: req.body.email, purpose: 'verification', timestamp: Date.now() },
                process.env.ACCESS_TOKEN_SECRET,
                { expiresIn: '72h' }
            );
            const existingUser = await User.findOne({ ver_code: verCode });
            if (!existingUser) {
                isUnique = true;
            }
        }

        const tempPassword = crypto.randomBytes(6).toString('hex');

        const salt = await bcrypt.genSalt(saltRounds);
        const hash = await bcrypt.hash(tempPassword, salt);

        const user = await User.create({
            username: username,
            email: req.body.email,
            hash_password: hash,
            role: 'user',
            created_at: Date.now(),
            updated_at: Date.now(),
            organization: req.body.organization,
            ver_code: verCode,
            is_verified: false,
            meta: {
                first_name: req.body.name,
                last_name: req.body.surname,
                phone: req.body.phone,
                address: req.body.address,
                city: req.body.city,
                state: req.body.state,
                zip: req.body.zip,
                country: req.body.country,
                agreement_start_date: req.body.agreement_start_date,
                agreement_end_date: req.body.agreement_end_date,
                agreement_status: req.body.agreement_status,
                agreement_type: req.body.agreement_type,
                agreement_file: req.body.agreement_file,
            }
        });

        await mail.sendVerificationEmail(user.email, verCode, username, tempPassword);

        res.send({
            ...user.toObject(),
            tempPassword: tempPassword
        });
    } catch (err) {
        console.error("Błąd podczas rejestracji:", err);
        res.send(err);
    }
})

router.get('/set-password', (req, res, next) => {
    const token = req.query.token;
    if (!token) {
        return res.status(400).render('404', {
            title: 'Brak tokenu',
            icon: '/images/dyspoflex-ico.svg'
        });
    }

    jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
        if (err) {
            return res.status(400).render('404', {
                title: 'Link aktywacyjny wygasł lub jest nieprawidłowy',
                icon: '/images/dyspoflex-ico.svg'
            });
        }

        User.findOne({ ver_code: token }).then(user => {
            if (!user) {
                return res.status(400).render('404', {
                    title: 'Konto zostało już aktywowane lub link jest nieaktualny',
                    icon: '/images/dyspoflex-ico.svg'
                });
            }

            res.render('set-password', {
                title: 'Ustaw hasło',
                icon: '/images/dyspoflex-ico.svg',
                token: token
            });
        }).catch(err => {
            res.status(500).render('404', {
                title: 'Błąd serwera',
                icon: '/images/dyspoflex-ico.svg'
            });
        });
    });
})

router.post('/set-password', async (req, res, next) => {
    const token = req.query.token;
    const { password, confirm_password } = req.body;

    if (!token) {
        return res.status(400).render('404', {
            title: 'Brak tokenu',
            icon: '/images/dyspoflex-ico.svg'
        });
    }

    if (!password || password !== confirm_password) {
        return res.render('set-password', {
            title: 'Ustaw hasło',
            icon: '/images/dyspoflex-ico.svg',
            token: token,
            error: 'Hasła muszą być identyczne i nie mogą być puste.'
        });
    }

    try {
        const decoded = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);

        const user = await User.findOne({ ver_code: token });
        if (!user) {
            return res.status(400).render('404', {
                title: 'Link aktywacyjny wygasł lub został już użyty',
                icon: '/images/dyspoflex-ico.svg'
            });
        }

        const salt = await bcrypt.genSalt(saltRounds);
        const hash = await bcrypt.hash(password, salt);

        user.hash_password = hash;
        user.is_verified = true;
        user.ver_code = null;
        await user.save();

        const authToken = generateToken(user);
        res.cookie('authcookie', authToken, getCookieOptions(req));

        res.redirect('/');
    } catch (err) {
        console.error("Błąd podczas ustawiania hasła:", err);
        res.status(400).render('404', {
            title: 'Link aktywacyjny wygasł lub jest nieprawidłowy',
            icon: '/images/dyspoflex-ico.svg'
        });
    }
})

router.get("/forgot-password", (req, res, next) => {
    res.render('forgot-password', {
        title: 'Odzyskiwanie hasła',
        icon: '/images/dyspoflex-ico.svg'
    });
})

router.post("/forgot-password", async (req, res, next) => {
    const { email } = req.body;
    if (!email) {
        return res.render('forgot-password', {
            title: 'Odzyskiwanie hasła',
            icon: '/images/dyspoflex-ico.svg',
            error: 'Proszę wprowadzić adres e-mail.'
        });
    }

    try {
        const user = await User.findOne({ email: email });
        if (!user) {
            // To avoid email enumeration, we show a generic success message
            return res.render('forgot-password', {
                title: 'Odzyskiwanie hasła',
                icon: '/images/dyspoflex-ico.svg',
                success: 'Jeśli podany adres e-mail istnieje w systemie, wysłaliśmy na niego link do resetowania hasła.'
            });
        }

        const resetToken = jwt.sign(
            { email: user.email, purpose: 'reset-password', timestamp: Date.now() },
            process.env.ACCESS_TOKEN_SECRET,
            { expiresIn: '1h' }
        );

        user.reset_token = resetToken;
        await user.save();

        const host = req.headers.host || 'localhost:3000';
        await mail.sendPasswordResetEmail(user.email, resetToken, host);

        res.render('forgot-password', {
            title: 'Odzyskiwanie hasła',
            icon: '/images/dyspoflex-ico.svg',
            success: 'Jeśli podany adres e-mail istnieje w systemie, wysłaliśmy na niego link do resetowania hasła.'
        });
    } catch (err) {
        console.error("Błąd podczas odzyskiwania hasła:", err);
        res.render('forgot-password', {
            title: 'Odzyskiwanie hasła',
            icon: '/images/dyspoflex-ico.svg',
            error: 'Wystąpił błąd serwera. Spróbuj ponownie.'
        });
    }
})

router.get('/reset-password', (req, res, next) => {
    const token = req.query.token;
    if (!token) {
        return res.status(400).render('404', {
            title: 'Brak tokenu',
            icon: '/images/dyspoflex-ico.svg'
        });
    }

    jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
        if (err || decoded.purpose !== 'reset-password') {
            return res.status(400).render('404', {
                title: 'Link resetujący wygasł lub jest nieprawidłowy',
                icon: '/images/dyspoflex-ico.svg'
            });
        }

        User.findOne({ reset_token: token }).then(user => {
            if (!user) {
                return res.status(400).render('404', {
                    title: 'Link resetujący wygasł lub został już użyty',
                    icon: '/images/dyspoflex-ico.svg'
                });
            }

            res.render('reset-password', {
                title: 'Zresetuj hasło',
                icon: '/images/dyspoflex-ico.svg',
                token: token
            });
        }).catch(err => {
            res.status(500).render('404', {
                title: 'Błąd serwera',
                icon: '/images/dyspoflex-ico.svg'
            });
        });
    });
})

router.post('/reset-password', async (req, res, next) => {
    const token = req.query.token;
    const { password, confirm_password } = req.body;

    if (!token) {
        return res.status(400).render('404', {
            title: 'Brak tokenu',
            icon: '/images/dyspoflex-ico.svg'
        });
    }

    if (!password || password !== confirm_password) {
        return res.render('reset-password', {
            title: 'Zresetuj hasło',
            icon: '/images/dyspoflex-ico.svg',
            token: token,
            error: 'Hasła muszą być identyczne i nie mogą być puste.'
        });
    }

    try {
        const decoded = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
        if (decoded.purpose !== 'reset-password') {
            return res.status(400).render('404', {
                title: 'Link resetujący wygasł lub jest nieprawidłowy',
                icon: '/images/dyspoflex-ico.svg'
            });
        }

        const user = await User.findOne({ reset_token: token });
        if (!user) {
            return res.status(400).render('404', {
                title: 'Link resetujący wygasł lub został już użyty',
                icon: '/images/dyspoflex-ico.svg'
            });
        }

        const salt = await bcrypt.genSalt(saltRounds);
        const hash = await bcrypt.hash(password, salt);

        user.hash_password = hash;
        user.reset_token = null;
        await user.save();

        res.render('login', {
            title: 'Logowanie',
            icon: '/images/dyspoflex-ico.svg',
            success: 'Hasło zostało pomyślnie zresetowane. Zaloguj się za pomocą nowego hasła.'
        });
    } catch (err) {
        console.error("Błąd podczas resetowania hasła:", err);
        res.status(400).render('404', {
            title: 'Link resetujący wygasł lub jest nieprawidłowy',
            icon: '/images/dyspoflex-ico.svg'
        });
    }
})

const checkAndCreateAdmin = () => {
    User.findOne({
        username: 'admin'
    }).then(user => {
        if (user === null) {
            createAdmin()
        }
    }).catch(err => {
        console.error("Failed to check or create admin user:", err);
    });
};

if (process.env.NODE_ENV === 'development') {
    if (mongoose.connection.readyState === 1) {
        checkAndCreateAdmin();
    } else {
        mongoose.connection.once('open', () => {
            checkAndCreateAdmin();
        });
    }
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
                email: 'admin@outlook.com',
                hash_password: hash,
                role: 'admin',
                created_at: Date.now(),
                updated_at: Date.now(),
                organization: 'global',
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