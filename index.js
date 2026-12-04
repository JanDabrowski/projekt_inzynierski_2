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
const { seedTestData } = require('./seed')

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
app.use(express.json());
app.use(bodyParser.urlencoded({ extended: true }));
hbs.registerPartials(path.join(__dirname, 'views', 'partials'))
hbs.registerHelper('json', function (context) {
    return JSON.stringify(context);
});
hbs.registerHelper('eq', function (a, b) {
    return a === b;
});


app.use("/", userRouter)
app.use("/", adminRouter)
app.use("/", plannerRouter)

const POLISH_MONTHS = [
    'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
    'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
];
const POLISH_DAYS_FULL = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];

app.get('/', authenticateToken, async (req, res) => {
    try {
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonthIndex = now.getMonth(); // 0-11
        const currentMonth = currentMonthIndex + 1; // 1-12
        const currentDay = now.getDate();
        const todayStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;

        // Next month for availability
        let nextMonthIndex = currentMonthIndex + 1;
        let targetYear = currentYear;
        if (nextMonthIndex > 11) {
            nextMonthIndex = 0;
            targetYear += 1;
        }
        const nextMonth = nextMonthIndex + 1;
        const nextMonthName = POLISH_MONTHS[nextMonthIndex];

        // Organization
        let orgName = req.user.organization;
        let org = null;
        if (orgName && orgName !== 'global') {
            org = await db.Organization.findOne({ name: orgName }).lean();
        } else {
            org = await db.Organization.findOne().lean();
        }

        const deadlineDay = org?.settings?.availability_to_days || 15;
        const isLocked = currentDay > deadlineDay;
        const daysRemaining = deadlineDay - currentDay;

        // User's availability for next month
        const nextMonthAvail = await db.Availability.findOne({
            user: req.user._id,
            month: nextMonth,
            year: targetYear
        }).lean();

        let availDeclaredDays = 0;
        if (nextMonthAvail && Array.isArray(nextMonthAvail.entries)) {
            availDeclaredDays = nextMonthAvail.entries.filter(e => e.status && e.status !== 'unavailable').length;
        }

        // Find user's upcoming shifts from published schedules
        const publishedSchedules = await db.Shifts.find({
            status: 'published',
            ...(req.user.organization && req.user.organization !== 'global' ? { organization: req.user.organization } : {})
        }).sort({ year: 1, month: 1 }).lean();

        const upcomingShifts = [];
        let currentMonthShiftsCount = 0;

        publishedSchedules.forEach(sched => {
            if (Array.isArray(sched.schedule)) {
                sched.schedule.forEach(dayItem => {
                    if (Array.isArray(dayItem.shifts)) {
                        dayItem.shifts.forEach(s => {
                            const isAssigned = Array.isArray(s.assigned) && s.assigned.some(u => String(u.user_id) === String(req.user._id));
                            if (isAssigned) {
                                if (sched.month === currentMonth && sched.year === currentYear) {
                                    currentMonthShiftsCount++;
                                }
                                if (dayItem.date >= todayStr) {
                                    const dateObj = new Date(dayItem.date + 'T00:00:00');
                                    upcomingShifts.push({
                                        date: dayItem.date,
                                        day: dayItem.day,
                                        dayName: POLISH_DAYS_FULL[dateObj.getDay()] || '',
                                        shift_name: s.shift_name,
                                        start: s.start,
                                        end: s.end
                                    });
                                }
                            }
                        });
                    }
                });
            }
        });

        // Sort upcoming by date ascending
        upcomingShifts.sort((a, b) => a.date.localeCompare(b.date));
        const nextShift = upcomingShifts[0] || null;

        // Admin stats if user is admin
        let crewCount = 0;
        let schedulesCount = 0;
        if (req.user.role === 'admin') {
            const userFilter = (req.user.organization && req.user.organization !== 'global') ? { organization: req.user.organization } : {};
            crewCount = await db.User.countDocuments(userFilter);
            const schedFilter = (req.user.organization && req.user.organization !== 'global') ? { organization: req.user.organization } : {};
            schedulesCount = await db.Shifts.countDocuments(schedFilter);
        }

        res.render('index', {
            title: 'Panel główny - Dyspoflex',
            icon: '/images/dyspoflex-ico.svg',
            user: req.user,
            admin: req.user.role === 'admin',
            organization: orgName,
            todayDateFormatted: `${currentDay} ${POLISH_MONTHS[currentMonthIndex]} ${currentYear}`,
            nextShift: nextShift,
            upcomingShifts: upcomingShifts.slice(0, 5),
            currentMonthShiftsCount: currentMonthShiftsCount,
            nextMonthName: nextMonthName,
            targetYear: targetYear,
            deadlineDay: deadlineDay,
            isLocked: isLocked,
            daysRemaining: daysRemaining,
            hasSubmittedNextAvail: !!nextMonthAvail,
            availDeclaredDays: availDeclaredDays,
            crewCount: crewCount,
            schedulesCount: schedulesCount
        });
    } catch (err) {
        console.error("Błąd ładowania strony głównej:", err);
        res.render('index', {
            title: 'Strona główna',
            icon: '/images/dyspoflex-ico.svg',
            user: req.user,
            admin: req.user.role === 'admin'
        });
    }
});

app.use(authenticateToken, (req, res, next) => {
    res.status(404).render('404', {
        title: 'Strona nie znaleziona',
        icon: '/images/dyspoflex-ico.svg',
        user: req.user,
        admin: req.user.role === 'admin'
    })
})

db.connectDB().then(async () => {
    if (process.env.NODE_ENV === 'development') {
        try {
            const orgCount = await db.Organization.countDocuments()
            if (orgCount === 0) {
                await seedTestData()
            }
        } catch (err) {
            console.error('Błąd automatycznego seedowania danych testowych:', err)
        }
    }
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