const express = require("express")
const { authenticateToken } = require("../middleware/jwt")
const { User, Organization, Shifts, Availability } = require("../db")

const router = express.Router()

router.get("/admin", authenticateToken, (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    res.render("admin", {
        title: "Panel administracyjny",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        organization: req.user.organization,
        superadmin: req.user.organization === 'global'
    })
})

router.get("/admin/crew", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    let users;
    if (req.user.organization === 'global') {
        users = await User.find()
    } else {
        users = await User.find({ organization: req.user.organization })
    }
    res.render("admin-crew-settings", {
        title: "Załoga",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        users: users
    })
})

router.get('/admin/crew/delete/:id', authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    const user = await User.findByIdAndDelete(req.params.id)
    res.redirect("/admin/crew")
})

router.get("/admin/organizations/register", authenticateToken, (req, res) => {
    if (req.user.role !== "admin" && req.user.organization !== 'global') {
        return res.redirect("/")
    }
    res.render("reg-org", {
        title: "Rejestracja organizacji",
        user: req.user,
        organization: req.user.organization,
        superadmin: req.user.organization === 'global',
        icon: "/images/dyspoflex-ico.svg"
    })
})

router.post('/admin/organizations/register', authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    Organization.create({
        name: req.body.name,
        address: req.body.address,
        zipCode: req.body.zipCode,
        city: req.body.city,
        NIP: req.body.NIP,
        settings: {
            availability_to_days: parseInt(req.body.availability_to_days) || 14,
            shifts: [
                { name: 'Poranna', start: '08:00', end: '16:00' }
            ]
        }
    })
    res.redirect('/admin/organizations')
})

router.get("/admin/organizations", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    let organizations;
    if (req.user.organization === 'global') {
        organizations = await Organization.find().lean()
    } else {
        organizations = await Organization.find({ name: req.user.organization }).lean()
    }
    res.render("admin-org-settings", {
        title: "Organizacja",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        organizations: organizations,
        admin: req.user.role === 'admin',
        organization: req.user.organization

    })
})

router.get("/admin/organization", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    const org = await Organization.findOne({ name: req.user.organization }).lean()
    if (org) {
        return res.redirect(`/admin/org/edit/${org._id}`)
    }
})

router.get("/admin/org/edit/:id", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    const org = await Organization.findById(req.params.id).lean()
    //if (!org) return res.redirect('/admin/organizations')

    if (req.user.organization !== 'global' && req.user.organization !== org.name) {
        return res.redirect('/admin/organizations')
    }
    res.render("admin-org-edit", {
        title: "Edycja organizacji",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        organization: req.user.organization,
        superadmin: req.user.organization === 'global',
        org: org
    })
})

router.post("/admin/org/edit/:id", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    try {
        const orgId = req.params.id;
        const org = await Organization.findById(orgId);
        if (!org) return res.redirect('/admin/organizations');

        if (req.user.organization !== 'global' && req.user.organization !== org.name) {
            return res.redirect('/admin/organizations');
        }

        org.name = req.body.name;
        org.short_name = req.body.short_name;
        if (!org.settings) org.settings = {};
        org.settings.availability_to_days = parseInt(req.body.availability_to_days) || 15;
        org.settings.open_hours = {
            start: req.body.open_hours_start,
            end: req.body.open_hours_end
        };

        if (req.body.shifts) {
            org.settings.shifts = JSON.parse(req.body.shifts);
        } else {
            org.settings.shifts = [];
        }

        await org.save();
        res.redirect('/admin/organizations');
    } catch (err) {
        console.error(err);
        res.redirect('/admin/org/edit/' + req.params.id);
    }
})

const POLISH_MONTHS = [
    'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
    'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
];
const POLISH_DAYS_SHORT = ['Nd', 'Pn', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob'];
const POLISH_DAYS_FULL = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];

// Main schedules dashboard (archival schedules + employee availability)
router.get("/admin/grafiki", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.redirect("/");

    try {
        const now = new Date();
        const defaultYear = now.getFullYear();
        let nextMonth = now.getMonth() + 2; // 1-12
        let targetYear = defaultYear;
        if (nextMonth > 12) {
            nextMonth = 1;
            targetYear += 1;
        }

        const selectedMonth = parseInt(req.query.month) || nextMonth;
        const selectedYear = parseInt(req.query.year) || targetYear;

        const isGlobalAdmin = req.user.organization === 'global';
        const allOrgs = await Organization.find().sort({ name: 1 }).lean();

        let orgName = req.user.organization;
        if (isGlobalAdmin) {
            orgName = req.query.org || (allOrgs[0] ? allOrgs[0].name : '');
        }

        let org = null;
        if (orgName) {
            org = await Organization.findOne({ name: orgName }).lean();
        }

        // Schedules list for selected organization
        const scheduleFilter = orgName ? { organization: orgName } : {};
        const rawSchedules = await Shifts.find(scheduleFilter).sort({ year: -1, month: -1, created_at: -1 }).lean();
        const schedules = rawSchedules.map(s => ({
            ...s,
            monthName: POLISH_MONTHS[s.month - 1] || `Miesiąc ${s.month}`,
            isPublished: s.status === 'published'
        }));

        // Employees in selected organization (including admins so admin can plan themselves)
        const userFilter = orgName ? { organization: orgName } : {};
        let employees = await User.find(userFilter).lean();
        const currentUserIdStr = String(req.user._id);
        if (!employees.some(e => String(e._id) === currentUserIdStr)) {
            const adminDoc = req.user.toObject ? req.user.toObject() : req.user;
            employees.unshift(adminDoc);
        }

        // Availabilities for selected month & year
        const availabilities = await Availability.find({
            month: selectedMonth,
            year: selectedYear,
            user: { $in: employees.map(e => e._id) }
        }).lean();

        const availMap = new Map();
        availabilities.forEach(a => {
            availMap.set(String(a.user), a);
        });

        // Compute summary for each employee
        const employeeAvailabilities = employees.map(emp => {
            const userAvail = availMap.get(String(emp._id));
            let availableDays = 0;
            let shiftsCount = 0;
            let unavailableDays = 0;

            if (userAvail && Array.isArray(userAvail.entries)) {
                userAvail.entries.forEach(e => {
                    if (e.status === 'available') availableDays++;
                    else if (e.status === 'shift' || e.status === 'custom') shiftsCount++;
                    else if (e.status === 'unavailable') unavailableDays++;
                });
            }

            return {
                _id: emp._id,
                name: `${emp.meta?.first_name || ''} ${emp.meta?.last_name || ''}`.trim() || emp.username,
                email: emp.email,
                hasSubmitted: !!userAvail,
                availableDays,
                shiftsCount,
                unavailableDays,
                general_note: userAvail ? userAvail.general_note : '',
                entries: userAvail ? userAvail.entries : []
            };
        });

        res.render("admin-shifts-settings", {
            title: "Zarządzanie grafikami",
            icon: "/images/dyspoflex-ico.svg",
            user: req.user,
            admin: req.user.role === 'admin',
            isGlobalAdmin: isGlobalAdmin,
            organizations: allOrgs.map(o => ({ ...o, isSelected: o.name === orgName })),
            organization: orgName,
            org: org,
            schedules: schedules,
            employeeAvailabilities: employeeAvailabilities,
            selectedMonth: selectedMonth,
            selectedMonthName: POLISH_MONTHS[selectedMonth - 1],
            selectedYear: selectedYear,
            monthsList: POLISH_MONTHS.map((name, i) => ({ num: i + 1, name, isSelected: i + 1 === selectedMonth })),
            yearsList: [defaultYear - 1, defaultYear, defaultYear + 1, defaultYear + 2].map(y => ({ year: y, isSelected: y === selectedYear }))
        });
    } catch (err) {
        console.error("Błąd pobierania zarządzania grafikami:", err);
        res.redirect("/admin");
    }
});

// Schedule Creator / Editor
router.get("/admin/grafiki/kreator", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.redirect("/");

    try {
        const scheduleId = req.query.id;
        let existingSchedule = null;
        if (scheduleId) {
            existingSchedule = await Shifts.findById(scheduleId).lean();
        }

        const now = new Date();
        const defaultYear = now.getFullYear();
        let nextMonth = now.getMonth() + 2;
        let targetYear = defaultYear;
        if (nextMonth > 12) {
            nextMonth = 1;
            targetYear += 1;
        }

        const month = existingSchedule ? existingSchedule.month : (parseInt(req.query.month) || nextMonth);
        const year = existingSchedule ? existingSchedule.year : (parseInt(req.query.year) || targetYear);

        const isGlobalAdmin = req.user.organization === 'global';
        const allOrgs = await Organization.find().sort({ name: 1 }).lean();

        let orgName = req.user.organization;
        if (existingSchedule && existingSchedule.organization) {
            orgName = existingSchedule.organization;
        } else if (isGlobalAdmin) {
            orgName = req.query.org || (allOrgs[0] ? allOrgs[0].name : '');
        }

        let org = null;
        if (orgName) {
            org = await Organization.findOne({ name: orgName }).lean();
        }

        const shifts = (org && org.settings && Array.isArray(org.settings.shifts) && org.settings.shifts.length > 0)
            ? org.settings.shifts
            : (org && org.settings && Array.isArray(org.settings.shifts)) ? org.settings.shifts : [];

        // Employees
        const userFilter = (orgName && orgName !== 'global') ? { organization: orgName } : {};
        let employees = await User.find(userFilter).lean();
        const currentUserIdStr = String(req.user._id);
        if (!employees.some(e => String(e._id) === currentUserIdStr)) {
            const adminDoc = req.user.toObject ? req.user.toObject() : req.user;
            employees.unshift(adminDoc);
        }

        // Availabilities
        const availabilities = await Availability.find({
            month: month,
            year: year,
            user: { $in: employees.map(e => e._id) }
        }).lean();

        const availMap = new Map();
        availabilities.forEach(a => {
            const mapByDay = {};
            if (Array.isArray(a.entries)) {
                a.entries.forEach(e => { mapByDay[e.day] = e; });
            }
            availMap.set(String(a.user), {
                general_note: a.general_note,
                days: mapByDay
            });
        });

        const employeeList = employees.map(e => ({
            _id: String(e._id),
            name: `${e.meta?.first_name || ''} ${e.meta?.last_name || ''}`.trim() || e.username,
            email: e.email,
            avail: availMap.get(String(e._id)) || null
        }));

        // Days calculation
        const daysInMonth = new Date(year, month, 0).getDate();
        const daysList = [];
        for (let d = 1; d <= daysInMonth; d++) {
            const dateObj = new Date(year, month - 1, d);
            const jsDay = dateObj.getDay(); // 0 is Sun, 6 is Sat
            daysList.push({
                day: d,
                date: `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                dayOfWeekName: POLISH_DAYS_FULL[jsDay],
                dayOfWeekShort: POLISH_DAYS_SHORT[jsDay],
                isWeekend: jsDay === 0 || jsDay === 6
            });
        }

        res.render("admin-shifts-builder", {
            title: existingSchedule ? `Edycja grafiku: ${POLISH_MONTHS[month - 1]} ${year}` : `Nowy grafik: ${POLISH_MONTHS[month - 1]} ${year}`,
            icon: "/images/dyspoflex-ico.svg",
            user: req.user,
            admin: req.user.role === 'admin',
            isGlobalAdmin: isGlobalAdmin,
            organizations: allOrgs.map(o => ({ ...o, isSelected: o.name === orgName })),
            organization: orgName,
            month: month,
            monthName: POLISH_MONTHS[month - 1],
            year: year,
            days: daysList,
            shifts: shifts,
            employees: employeeList,
            existingSchedule: existingSchedule,
            scheduleId: existingSchedule ? String(existingSchedule._id) : '',
            status: existingSchedule ? existingSchedule.status : 'draft'
        });
    } catch (err) {
        console.error("Błąd kreatora grafiku:", err);
        res.redirect("/admin/grafiki");
    }
});

// Save / Publish schedule
router.post("/admin/grafiki/zapisz", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.status(403).json({ success: false, error: "Brak uprawnień" });

    try {
        const { scheduleId, organization, month, year, status, demand, schedule } = req.body;

        const updateData = {
            organization: organization || req.user.organization,
            month: parseInt(month),
            year: parseInt(year),
            title: `Grafik - ${POLISH_MONTHS[parseInt(month) - 1]} ${year}`,
            status: status === 'published' ? 'published' : 'draft',
            demand: Array.isArray(demand) ? demand : [],
            schedule: Array.isArray(schedule) ? schedule : [],
            updated_by: req.user.username,
            updated_at: new Date()
        };

        if (status === 'published') {
            updateData.published_at = new Date();
        }

        let doc;
        if (scheduleId) {
            doc = await Shifts.findByIdAndUpdate(scheduleId, updateData, { new: true });
        } else {
            updateData.created_by = req.user.username;
            updateData.created_at = new Date();
            doc = await Shifts.create(updateData);
        }

        res.json({
            success: true,
            id: doc._id,
            status: doc.status,
            message: doc.status === 'published' ? 'Grafik został pomyślnie opublikowany dla pracowników!' : 'Grafik został zapisany jako wersja robocza.'
        });
    } catch (err) {
        console.error("Błąd zapisu grafiku:", err);
        res.status(500).json({ success: false, error: "Wystąpił błąd podczas zapisywania grafiku." });
    }
});

// Delete schedule
router.get("/admin/grafiki/usun/:id", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.redirect("/");
    try {
        await Shifts.findByIdAndDelete(req.params.id);
        res.redirect("/admin/grafiki");
    } catch (err) {
        console.error("Błąd usuwania grafiku:", err);
        res.redirect("/admin/grafiki");
    }
});

module.exports = router
