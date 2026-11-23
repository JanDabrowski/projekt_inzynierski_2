const express = require("express")
const { authenticateToken } = require("../middleware/jwt")
const { User, Organization, Shifts } = require("../db")

const router = express.Router()

router.get("/moj-grafik", authenticateToken, async (req, res) => {
    const isGlobal = req.user.organization === 'global';
    const filter = isGlobal
        ? { status: 'published' }
        : { organization: req.user.organization, status: 'published' };

    const publishedSchedules = await Shifts.find(filter).sort({ year: -1, month: -1 }).lean();

    const userShifts = [];
    publishedSchedules.forEach(sched => {
        if (Array.isArray(sched.schedule)) {
            sched.schedule.forEach(dayItem => {
                if (Array.isArray(dayItem.shifts)) {
                    dayItem.shifts.forEach(s => {
                        const isAssigned = Array.isArray(s.assigned) && s.assigned.some(u => String(u.user_id) === String(req.user._id));
                        if (isAssigned) {
                            userShifts.push({
                                date: dayItem.date,
                                label: s.shift_name,
                                start: s.start,
                                end: s.end,
                                type: s.shift_name.toLowerCase().includes('noc') ? 'night' : (s.shift_name.toLowerCase().includes('popołud') ? 'afternoon' : 'morning')
                            });
                        }
                    });
                }
            });
        }
    });

    res.render("myshifts", {
        title: "Mój grafik",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        organization: req.user.organization,
        shifts: userShifts
    })
})

module.exports = router