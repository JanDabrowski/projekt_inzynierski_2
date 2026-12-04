const { User, Organization, Availability } = require("../db")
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

router.get("/reg", authenticateToken, async (req, res, next) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    try {
        const organizations = await Organization.find().sort({ name: 1 }).lean();
        res.render("reg", {
            title: 'Rejestracja pracownika',
            user: req.user,
            admin: req.user.role === 'admin',
            isGlobalAdmin: req.user.organization === 'global',
            organizations: organizations,
            defaultOrganization: req.user.organization !== 'global' ? req.user.organization : '',
            icon: '/images/dyspoflex-ico.svg'
        });
    } catch (err) {
        console.error("Błąd podczas pobierania organizacji:", err);
        res.render("reg", {
            title: 'Rejestracja pracownika',
            user: req.user,
            admin: req.user.role === 'admin',
            isGlobalAdmin: req.user.organization === 'global',
            organizations: [],
            error: 'Nie udało się pobrać listy organizacji.',
            icon: '/images/dyspoflex-ico.svg'
        });
    }
})

router.post("/reg", authenticateToken, async (req, res, next) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }

    const fetchOrgs = async () => {
        return await Organization.find().sort({ name: 1 }).lean();
    };

    const organizationName = req.body.organization ? req.body.organization.trim() : '';
    const isGlobalAdmin = req.user.organization === 'global';
    if (!organizationName) {
        const organizations = await fetchOrgs();
        return res.status(400).render('reg', {
            title: 'Rejestracja pracownika',
            user: req.user,
            admin: req.user.role === 'admin',
            isGlobalAdmin: isGlobalAdmin,
            organizations: organizations,
            formData: req.body,
            error: 'Proszę wybrać organizację z listy.',
            icon: '/images/dyspoflex-ico.svg'
        });
    }

    const orgExists = await Organization.findOne({ name: organizationName });
    if (!orgExists && organizationName !== 'global') {
        const organizations = await fetchOrgs();
        return res.status(400).render('reg', {
            title: 'Rejestracja pracownika',
            user: req.user,
            admin: req.user.role === 'admin',
            isGlobalAdmin: isGlobalAdmin,
            organizations: organizations,
            formData: req.body,
            error: 'Wybrana organizacja nie istnieje w systemie.',
            icon: '/images/dyspoflex-ico.svg'
        });
    }

    const crypto = require('crypto');
    const username = req.body.email;
    const existingUser = await User.findOne({ username: username });
    if (existingUser) {
        const organizations = await fetchOrgs();
        return res.status(400).render('reg', {
            title: 'Rejestracja pracownika',
            user: req.user,
            admin: req.user.role === 'admin',
            isGlobalAdmin: isGlobalAdmin,
            organizations: organizations,
            formData: req.body,
            error: 'Użytkownik o podanym adresie e-mail już istnieje.',
            icon: '/images/dyspoflex-ico.svg'
        });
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
            const existingUserVer = await User.findOne({ ver_code: verCode });
            if (!existingUserVer) {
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
            organization: organizationName,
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

        try {
            await mail.sendVerificationEmail(user.email, verCode, username, tempPassword);
        } catch (mailErr) {
            console.error("Błąd podczas wysyłania e-maila weryfikacyjnego:", mailErr);
        }

        if (req.headers.accept && req.headers.accept.includes('application/json') && !req.headers.accept.includes('text/html')) {
            return res.send({
                ...user.toObject(),
                tempPassword: tempPassword
            });
        }

        const organizations = await fetchOrgs();
        res.render('reg', {
            title: 'Rejestracja pracownika',
            user: req.user,
            admin: req.user.role === 'admin',
            isGlobalAdmin: isGlobalAdmin,
            organizations: organizations,
            success: `Pracownik ${user.meta.first_name} ${user.meta.last_name} (${user.email}) został pomyślnie zarejestrowany i przypisany do organizacji "${user.organization}".`,
            icon: '/images/dyspoflex-ico.svg'
        });
    } catch (err) {
        console.error("Błąd podczas rejestracji:", err);
        const organizations = await fetchOrgs();
        res.status(500).render('reg', {
            title: 'Rejestracja pracownika',
            user: req.user,
            admin: req.user.role === 'admin',
            isGlobalAdmin: isGlobalAdmin,
            organizations: organizations,
            formData: req.body,
            error: 'Wystąpił nieoczekiwany błąd serwera podczas rejestracji.',
            icon: '/images/dyspoflex-ico.svg'
        });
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
const POLISH_MONTHS = [
    'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
    'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
];
const POLISH_MONTHS_GEN = [
    'stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca',
    'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'
];
const POLISH_DAYS = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
const POLISH_DAYS_SHORT = ['Nd', 'Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb'];

router.get('/dyspozycyjnosc', authenticateToken, async (req, res, next) => {
    try {
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth(); // 0 - 11
        const currentDay = now.getDate();

        // Calculate next month (target month for availability submission)
        let targetMonthIndex = currentMonth + 1;
        let targetYear = currentYear;
        if (targetMonthIndex > 11) {
            targetMonthIndex = 0;
            targetYear += 1;
        }
        const targetMonth = targetMonthIndex + 1; // 1 - 12

        // Organization & Admin-set deadline
        let org = null;
        if (req.user.organization && req.user.organization !== 'global') {
            org = await Organization.findOne({ name: req.user.organization }).lean();
        }
        if (!org) {
            org = await Organization.findOne().lean();
        }

        const deadlineDay = (org && org.settings && typeof org.settings.availability_to_days === 'number')
            ? org.settings.availability_to_days
            : 15;

        // Is submission locked? Available only until deadlineDay of current month (global admin is never locked out)
        const isGlobalAdmin = (req.user.organization === 'global');
        const isLocked = isGlobalAdmin ? false : (currentDay > deadlineDay);
        const daysRemaining = deadlineDay - currentDay;

        // Organization shifts (for global admin, gather shifts across all organizations)
        let shifts = (org && org.settings && Array.isArray(org.settings.shifts))
            ? org.settings.shifts
            : [];

        if (isGlobalAdmin) {
            const allOrgs = await Organization.find().lean();
            const shiftMap = new Map();
            allOrgs.forEach(o => {
                if (o.settings && Array.isArray(o.settings.shifts)) {
                    o.settings.shifts.forEach(s => {
                        if (s.name && !shiftMap.has(s.name)) {
                            shiftMap.set(s.name, s);
                        }
                    });
                }
            });
            if (shiftMap.size > 0) {
                shifts = Array.from(shiftMap.values());
            }
        }

        // Fetch user's existing availability record for target month/year
        const existingAvailability = await Availability.findOne({
            user: req.user._id,
            year: targetYear,
            month: targetMonth
        }).lean();

        const entriesMap = {};
        if (existingAvailability && Array.isArray(existingAvailability.entries)) {
            existingAvailability.entries.forEach(e => {
                entriesMap[e.day] = e;
            });
        }

        // Calculate days in the target month
        const daysInTargetMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
        const daysList = [];

        for (let d = 1; d <= daysInTargetMonth; d++) {
            const dateObj = new Date(targetYear, targetMonthIndex, d);
            const dayOfWeek = dateObj.getDay(); // 0 is Sunday, 6 is Saturday
            const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
            const existingEntry = entriesMap[d];

            const dateStr = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

            daysList.push({
                day: d,
                date: dateStr,
                dayOfWeekName: POLISH_DAYS[dayOfWeek],
                dayOfWeekShort: POLISH_DAYS_SHORT[dayOfWeek],
                dayOfWeek: dayOfWeek,
                isWeekend: isWeekend,
                status: existingEntry ? existingEntry.status : '',
                shift_name: existingEntry ? (existingEntry.shift_name || '') : '',
                time_start: existingEntry ? (existingEntry.time_start || '') : '',
                time_end: existingEntry ? (existingEntry.time_end || '') : '',
                note: existingEntry ? (existingEntry.note || '') : ''
            });
        }

        res.render('myavailability', {
            title: 'Moja dyspozycyjność',
            user: req.user,
            admin: req.user.role === 'admin',
            icon: '/images/dyspoflex-ico.svg',
            targetMonth: targetMonth,
            targetMonthIndex: targetMonthIndex,
            targetMonthName: POLISH_MONTHS[targetMonthIndex],
            targetYear: targetYear,
            currentDay: currentDay,
            currentMonthNameGen: POLISH_MONTHS_GEN[currentMonth],
            deadlineDay: deadlineDay,
            isLocked: isLocked,
            daysRemaining: daysRemaining,
            isLastDay: daysRemaining === 0,
            shifts: shifts,
            days: daysList,
            general_note: existingAvailability ? existingAvailability.general_note : '',
            hasExistingData: !!existingAvailability,
            lastUpdated: existingAvailability ? existingAvailability.updated_at : null,
            orgName: org ? org.name : (req.user.organization || 'Brak organizacji'),
            querySuccess: req.query.success === 'saved',
            queryError: req.query.error
        });
    } catch (err) {
        console.error('Błąd podczas ładowania dyspozycyjności:', err);
        next(err);
    }
});

router.post('/dyspozycyjnosc', authenticateToken, async (req, res, next) => {
    try {
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth();
        const currentDay = now.getDate();

        // Calculate next month
        let targetMonthIndex = currentMonth + 1;
        let targetYear = currentYear;
        if (targetMonthIndex > 11) {
            targetMonthIndex = 0;
            targetYear += 1;
        }
        const targetMonth = targetMonthIndex + 1;

        // Organization & Deadline
        let org = null;
        if (req.user.organization && req.user.organization !== 'global') {
            org = await Organization.findOne({ name: req.user.organization }).lean();
        }
        if (!org) {
            org = await Organization.findOne().lean();
        }

        const deadlineDay = (org && org.settings && typeof org.settings.availability_to_days === 'number')
            ? org.settings.availability_to_days
            : 15;

        const isGlobalAdmin = (req.user.organization === 'global');

        // Verify deadline: only allowed up to deadlineDay of current month (global admin is never locked out)
        if (!isGlobalAdmin && currentDay > deadlineDay) {
            const errorMsg = `Termin składania dyspozycyjności na miesiąc ${POLISH_MONTHS[targetMonthIndex]} minął w dniu ${deadlineDay} ${POLISH_MONTHS_GEN[currentMonth]}. Edycja została zablokowana.`;
            if (req.headers.accept?.includes('application/json') || req.is('json')) {
                return res.status(403).json({ success: false, error: errorMsg });
            }
            return res.redirect(`/dyspozycyjnosc?error=${encodeURIComponent(errorMsg)}`);
        }

        // Parse entries: could be sent as req.body.entries (JSON string or array)
        let entries = [];
        if (req.body.entries) {
            if (typeof req.body.entries === 'string') {
                try {
                    entries = JSON.parse(req.body.entries);
                } catch (e) {
                    entries = [];
                }
            } else if (Array.isArray(req.body.entries)) {
                entries = req.body.entries;
            }
        }

        // Clean and sanitize entries
        const daysInTargetMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
        const sanitizedEntries = [];

        for (let d = 1; d <= daysInTargetMonth; d++) {
            const clientEntry = entries.find(e => parseInt(e.day) === d) || {};
            const dateStr = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const status = ['available', 'unavailable', 'shift', 'custom'].includes(clientEntry.status)
                ? clientEntry.status
                : '';

            sanitizedEntries.push({
                day: d,
                date: dateStr,
                status: status,
                shift_name: clientEntry.shift_name ? String(clientEntry.shift_name).trim() : '',
                time_start: clientEntry.time_start ? String(clientEntry.time_start).trim() : '',
                time_end: clientEntry.time_end ? String(clientEntry.time_end).trim() : '',
                note: clientEntry.note ? String(clientEntry.note).trim() : ''
            });
        }

        const generalNote = req.body.general_note ? String(req.body.general_note).trim() : '';

        // Upsert availability - dla admina globalnego leci do organizacji 'global'
        const savedAvailability = await Availability.findOneAndUpdate(
            {
                user: req.user._id,
                year: targetYear,
                month: targetMonth
            },
            {
                user: req.user._id,
                username: req.user.username,
                organization: isGlobalAdmin ? 'global' : (req.user.organization || 'global'),
                year: targetYear,
                month: targetMonth,
                entries: sanitizedEntries,
                general_note: generalNote,
                updated_at: new Date()
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        if (req.headers.accept?.includes('application/json') || req.is('json')) {
            return res.json({
                success: true,
                message: `Dyspozycyjność na miesiąc ${POLISH_MONTHS[targetMonthIndex]} ${targetYear} została pomyślnie zapisana!`,
                availability: savedAvailability
            });
        }

        res.redirect('/dyspozycyjnosc?success=saved');
    } catch (err) {
        console.error('Błąd podczas zapisywania dyspozycyjności:', err);
        if (req.headers.accept?.includes('application/json') || req.is('json')) {
            return res.status(500).json({ success: false, error: 'Wystąpił błąd podczas zapisywania dyspozycyjności.' });
        }
        res.redirect('/dyspozycyjnosc?error=' + encodeURIComponent('Wystąpił błąd podczas zapisu.'));
    }
});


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
                is_verified: true,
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