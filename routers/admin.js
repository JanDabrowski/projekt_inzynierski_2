const express = require("express")
const { authenticateToken } = require("../middleware/jwt")
const { User, Organization, Shifts, Availability } = require("../db")
const ScheduleValidator = require("../validators/ScheduleValidator")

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
    const isGlobalAdmin = req.user.organization === 'global';
    let users;
    let selectedOrg = req.query.org || '';
    if (isGlobalAdmin) {
        if (selectedOrg && selectedOrg !== 'all') {
            users = await User.find({ organization: selectedOrg }).lean();
        } else {
            users = await User.find().lean();
        }
    } else {
        users = await User.find({ organization: req.user.organization }).lean();
    }

    const organizations = await Organization.find().sort({ name: 1 }).lean();

    res.render("admin-crew-settings", {
        title: "Załoga",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        isGlobalAdmin: isGlobalAdmin,
        queryError: req.query.error,
        querySuccess: req.query.success,
        organizations: organizations.map(o => ({ ...o, isSelected: o.name === selectedOrg })),
        selectedOrg: selectedOrg,
        users: users.map(u => ({
            ...u,
            isAdmin: u.role === 'admin',
            isActive: u.is_verified || u.is_active
        }))
    })
})

router.get("/admin/crew/edit/:id", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.redirect("/");

    const targetUser = await User.findById(req.params.id).lean();
    if (!targetUser) return res.redirect("/admin/crew");

    // Local admin can only view/edit users in their organization
    if (req.user.organization !== 'global' && targetUser.organization !== req.user.organization) {
        return res.redirect("/admin/crew");
    }

    const organizations = await Organization.find().sort({ name: 1 }).lean();

    const formatDateInput = (date) => {
        if (!date) return '';
        try {
            const d = new Date(date);
            return d.toISOString().split('T')[0];
        } catch (e) {
            return '';
        }
    };

    res.render("admin-crew-edit", {
        title: `Edycja pracownika: ${targetUser.meta?.first_name || ''} ${targetUser.meta?.last_name || ''}`,
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        isGlobalAdmin: req.user.organization === 'global',
        success: req.query.success === 'true',
        error: req.query.error || null,
        targetUser: {
            ...targetUser,
            agreement_start_str: formatDateInput(targetUser.meta?.agreement_start_date),
            agreement_end_str: formatDateInput(targetUser.meta?.agreement_end_date),
            fte: targetUser.meta?.fte || 1.0,
            absences: targetUser.meta?.absences || []
        },
        organizations: organizations.map(o => ({ ...o, isSelected: o.name === targetUser.organization })),
        isAdminRole: targetUser.role === 'admin',
        isUserRole: targetUser.role === 'user'
    });
});

router.post("/admin/crew/edit/:id", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.redirect("/");

    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.redirect("/admin/crew");

    // Check permissions: local admin only within their organization
    if (req.user.organization !== 'global' && targetUser.organization !== req.user.organization) {
        return res.status(403).redirect("/admin/crew?error=" + encodeURIComponent("Brak uprawnień do edycji pracownika innej organizacji."));
    }

    // Role assignment (admin or user)
    if (req.body.role === 'admin' || req.body.role === 'user') {
        targetUser.role = req.body.role;
    }

    // Organization (editable ONLY by global admin)
    if (req.user.organization === 'global' && req.body.organization) {
        targetUser.organization = req.body.organization;
    }

    // Email update
    if (req.body.email && req.body.email.trim() && req.body.email.trim() !== targetUser.email) {
        const newEmail = req.body.email.trim();
        const existingEmail = await User.findOne({ email: newEmail, _id: { $ne: targetUser._id } });
        if (existingEmail) {
            return res.redirect(`/admin/crew/edit/${targetUser._id}?error=${encodeURIComponent("Podany adres e-mail jest już zajęty przez innego użytkownika.")}`);
        }
        targetUser.email = newEmail;
        targetUser.username = newEmail;
    }

    // Verification / activation status
    targetUser.is_verified = req.body.is_verified === 'on' || req.body.is_verified === 'true' || req.body.is_verified === true;

    // Metadata
    if (!targetUser.meta) targetUser.meta = {};
    if (req.body.first_name) targetUser.meta.first_name = req.body.first_name.trim();
    if (req.body.last_name) targetUser.meta.last_name = req.body.last_name.trim();
    if (req.body.phone) targetUser.meta.phone = req.body.phone.trim();
    if (req.body.address) targetUser.meta.address = req.body.address.trim();
    if (req.body.city) targetUser.meta.city = req.body.city.trim();
    if (req.body.state) targetUser.meta.state = req.body.state.trim();
    if (req.body.zip) targetUser.meta.zip = req.body.zip.trim();
    if (req.body.country) targetUser.meta.country = req.body.country.trim();

    // Wymiar etatu (FTE) - kluczowe dla ScheduleValidator
    if (req.body.fte) {
        const parsedFte = parseFloat(req.body.fte);
        targetUser.meta.fte = (!isNaN(parsedFte) && parsedFte > 0) ? parsedFte : 1.0;
    }

    if (req.body.agreement_type) targetUser.meta.agreement_type = req.body.agreement_type;
    if (req.body.agreement_status) targetUser.meta.agreement_status = req.body.agreement_status;
    if (req.body.agreement_start_date) targetUser.meta.agreement_start_date = new Date(req.body.agreement_start_date);
    if (req.body.agreement_end_date) targetUser.meta.agreement_end_date = new Date(req.body.agreement_end_date);

    // Nieobecności i urlopy
    if (req.body.absences) {
        try {
            const parsedAbs = JSON.parse(req.body.absences);
            if (Array.isArray(parsedAbs)) {
                targetUser.meta.absences = parsedAbs;
            }
        } catch (e) { }
    }

    // Zmiana hasła przez administratora
    if (req.body.new_password && req.body.new_password.trim().length > 0) {
        const bcrypt = require('bcrypt');
        targetUser.hash_password = await bcrypt.hash(req.body.new_password.trim(), 10);
    }

    targetUser.updated_at = new Date();
    await targetUser.save();

    res.redirect(`/admin/crew/edit/${targetUser._id}?success=true`);
});

router.get('/admin/crew/delete/:id', authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.redirect("/admin/crew");

    if (req.user.organization !== 'global' && targetUser.organization !== req.user.organization) {
        return res.redirect("/admin/crew");
    }

    await User.findByIdAndDelete(req.params.id);
    res.redirect("/admin/crew");
})

router.get("/admin/organizations/register", authenticateToken, (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    if (req.user.organization !== 'global') {
        return res.redirect("/admin")
    }
    res.render("reg-org", {
        title: "Rejestracja organizacji",
        user: req.user,
        admin: req.user.role === 'admin',
        organization: req.user.organization,
        superadmin: true,
        icon: "/images/dyspoflex-ico.svg"
    })
})

router.post('/admin/organizations/register', authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    if (req.user.organization !== 'global') {
        return res.status(403).redirect("/admin")
    }
    await Organization.create({
        name: req.body.name,
        address: req.body.address,
        zip: req.body.zip || req.body.zipCode,
        city: req.body.city,
        state: req.body.state,
        country: req.body.country,
        tax_id: req.body.tax_id || req.body.NIP,
        settings: {
            availability_to_days: parseInt(req.body.availability_to_days) || 15,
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
    if (req.user.organization !== 'global') {
        return res.redirect("/admin")
    }
    const organizations = await Organization.find().sort({ name: 1 }).lean()
    res.render("admin-org-settings", {
        title: "Organizacje",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        organizations: organizations,
        admin: req.user.role === 'admin',
        superadmin: true,
        organization: req.user.organization

    })
})

router.get("/admin/organization", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    if (req.user.organization === 'global') {
        return res.redirect("/admin/organizations")
    }
    const org = await Organization.findOne({ name: req.user.organization }).lean()
    if (org) {
        return res.redirect(`/admin/org/edit/${org._id}`)
    }
    return res.redirect("/admin")
})

router.get("/admin/org/edit/:id", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    const isGlobalAdmin = req.user.organization === 'global';
    const org = await Organization.findById(req.params.id).lean()
    if (!org) {
        return res.redirect(isGlobalAdmin ? '/admin/organizations' : '/admin')
    }

    if (!isGlobalAdmin && req.user.organization !== org.name) {
        return res.redirect('/admin')
    }
    res.render("admin-org-edit", {
        title: "Edycja organizacji",
        icon: "/images/dyspoflex-ico.svg",
        user: req.user,
        admin: req.user.role === 'admin',
        organization: req.user.organization,
        superadmin: isGlobalAdmin,
        org: org
    })
})

router.post("/admin/org/edit/:id", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") {
        return res.redirect("/")
    }
    const isGlobalAdmin = req.user.organization === 'global';
    try {
        const orgId = req.params.id;
        const org = await Organization.findById(orgId);
        if (!org) return res.redirect(isGlobalAdmin ? '/admin/organizations' : '/admin');

        if (!isGlobalAdmin && req.user.organization !== org.name) {
            return res.redirect('/admin');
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

        // Dni robocze (0=Nd, 1=Pn, 2=Wt, 3=Śr, 4=Czw, 5=Pt, 6=Sob)
        if (req.body.working_days) {
            const wd = Array.isArray(req.body.working_days)
                ? req.body.working_days.map(Number)
                : [Number(req.body.working_days)];
            org.settings.working_days = wd.filter(d => d >= 0 && d <= 6);
        } else {
            org.settings.working_days = [];
        }

        await org.save();
        res.redirect(isGlobalAdmin ? '/admin/organizations' : '/admin');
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
const ORDERED_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

function getOrganizationWorkingDays(org) {
    if (org && org.settings && Array.isArray(org.settings.working_days)) {
        return org.settings.working_days
            .map(Number)
            .filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
    }
    return [1, 2, 3, 4, 5];
}

function generateSchedulePlan({ month, year, orgShifts = [], workingDays, employees = [], demand = [] }) {
    const monthNum = parseInt(month, 10);
    const yearNum = parseInt(year, 10);
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
    const pad = (n) => String(n).padStart(2, '0');

    const normalizedWorkingDays = Array.isArray(workingDays)
        ? workingDays.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6)
        : [1, 2, 3, 4, 5];
    const workingDaysSet = new Set(normalizedWorkingDays);

    const demandMap = new Map();
    if (Array.isArray(demand)) {
        demand.forEach(d => {
            demandMap.set(`${d.day}_${d.shift_name}`, parseInt(d.count, 10) || 0);
        });
    }

    const workHours = {};
    employees.forEach(e => { workHours[String(e._id)] = 0; });

    const unassignedShifts = [];
    const disqualifiedReasons = [];
    let totalDemandCount = 0;
    let totalAssignedCount = 0;

    const schedule = [];

    for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${yearNum}-${pad(monthNum)}-${pad(d)}`;
        const jsDay = new Date(yearNum, monthNum - 1, d).getDay();
        const isWorkingDay = workingDaysSet.has(jsDay);
        const dayAssignedUsers = new Set();
        const dayShifts = [];

        for (const shift of orgShifts) {
            const shiftName = shift.name;
            const shiftStart = shift.start;
            const shiftEnd = shift.end;

            const demandKey = `${d}_${shiftName}`;
            const demandCount = isWorkingDay
                ? (demandMap.has(demandKey) ? demandMap.get(demandKey) : 1)
                : 0;
            totalDemandCount += demandCount;

            const shiftObj = {
                shift_name: shiftName,
                name: shiftName,
                start: shiftStart,
                end: shiftEnd,
                demand: demandCount,
                assigned: []
            };

            if (demandCount > 0) {
                const validCandidates = [];

                for (const emp of employees) {
                    const empIdStr = String(emp._id);
                    if (dayAssignedUsers.has(empIdStr)) {
                        continue;
                    }

                    const val = ScheduleValidator.validateShiftAssignment({
                        month: monthNum,
                        year: yearNum,
                        schedule: schedule,
                        employees: employees,
                        day: d,
                        shift: shiftObj,
                        userId: emp._id
                    });

                    if (!val.canAssign) {
                        disqualifiedReasons.push({
                            day: d,
                            date: dateStr,
                            shiftName: shiftName,
                            employeeName: emp.name,
                            reason: val.errors[0].message
                        });
                        continue;
                    }

                    let score = 20;
                    if (emp.avail && emp.avail.days && emp.avail.days[d]) {
                        const dInfo = emp.avail.days[d];
                        if (dInfo.status === 'shift' && dInfo.shift_name === shiftName) {
                            score = 100;
                        } else if (dInfo.status === 'available') {
                            score = 80;
                        } else if (dInfo.status === 'custom') {
                            score = 60;
                        }
                    }

                    validCandidates.push({
                        emp: emp,
                        score: score,
                        currentHours: workHours[empIdStr] || 0
                    });
                }

                validCandidates.sort((a, b) => {
                    if (b.score !== a.score) return b.score - a.score;
                    return a.currentHours - b.currentHours;
                });

                const selected = validCandidates.slice(0, demandCount);
                const parsedShift = ScheduleValidator.parseShiftTimes(dateStr, shiftStart, shiftEnd);

                selected.forEach(c => {
                    const empIdStr = String(c.emp._id);
                    shiftObj.assigned.push({
                        user_id: c.emp._id,
                        name: c.emp.name
                    });
                    dayAssignedUsers.add(empIdStr);
                    workHours[empIdStr] = (workHours[empIdStr] || 0) + parsedShift.durationHours;
                    totalAssignedCount++;
                });

                if (shiftObj.assigned.length < demandCount) {
                    unassignedShifts.push({
                        day: d,
                        date: dateStr,
                        shiftName: shiftName,
                        required: demandCount,
                        assigned: shiftObj.assigned.length,
                        missing: demandCount - shiftObj.assigned.length
                    });
                }
            }

            dayShifts.push(shiftObj);
        }

        schedule.push({
            day: d,
            date: dateStr,
            shifts: dayShifts
        });
    }

    return {
        schedule,
        unassignedShifts,
        disqualifiedReasons,
        totalDemand: totalDemandCount,
        assignedTotal: totalAssignedCount,
        workingDays: normalizedWorkingDays
    };
}

// Helper do pobrania pracowników i ich deklaracji dla organizacji z uwzględnieniem administratora globalnego
async function getOrganizationEmployeesWithAvailability(orgName, month, year, optionsOrUser = {}) {
    const monthNum = parseInt(month, 10);
    const yearNum = parseInt(year, 10);
    const options = (optionsOrUser && optionsOrUser._id) ? { currentUser: optionsOrUser } : (optionsOrUser || {});

    // 1. Pracownicy należący do docelowej organizacji
    const userFilter = (orgName && orgName !== 'global') ? { organization: orgName } : {};
    let employees = await User.find(userFilter).lean();

    // 2. Jeśli orgName nie jest 'global', sprawdzamy administratorów globalnych:
    // Zasada: jak admin globalny dodaje swoje dyspo - leci to do organizacji GLOBAL,
    // w tym momencie globalny admin może zostać dodany do grafiku innej organizacji.
    if (orgName && orgName !== 'global') {
        const globalAdmins = await User.find({ organization: 'global', role: 'admin' }).lean();
        if (globalAdmins.length > 0) {
            const globalAdminIds = globalAdmins.map(g => g._id);

            // Pobieramy dostępności złożone przez administratorów globalnych na dany miesiąc i rok
            const globalAvails = await Availability.find({
                user: { $in: globalAdminIds },
                month: monthNum,
                year: yearNum
            }).lean();

            const globalAdminIdsWithAvail = new Set(globalAvails.map(a => String(a.user)));

            // Sprawdzamy czy któryś admin globalny jest już przypisany w grafiku (np. przy edycji istniejącego grafiku)
            const assignedIds = new Set();
            const checkScheduleForAssigned = (sched) => {
                if (Array.isArray(sched)) {
                    sched.forEach(d => {
                        if (Array.isArray(d.shifts)) {
                            d.shifts.forEach(s => {
                                if (Array.isArray(s.assigned)) {
                                    s.assigned.forEach(a => {
                                        const uid = a.user_id || a._id || a.userId;
                                        if (uid) assignedIds.add(String(uid));
                                    });
                                }
                            });
                        }
                    });
                }
            };

            if (options.existingSchedule && options.existingSchedule.schedule) {
                checkScheduleForAssigned(options.existingSchedule.schedule);
            }
            if (options.schedule) {
                checkScheduleForAssigned(options.schedule);
            }
            if (options.targetUserId) {
                assignedIds.add(String(options.targetUserId));
            }

            // Dołączamy tylko tych administratorów globalnych, którzy złożyli dyspozycyjność lub są już przypisani w tym grafiku
            for (const ga of globalAdmins) {
                const gaIdStr = String(ga._id);
                const isAlreadyPresent = employees.some(e => String(e._id) === gaIdStr);
                if (!isAlreadyPresent && (globalAdminIdsWithAvail.has(gaIdStr) || assignedIds.has(gaIdStr))) {
                    employees.push(ga);
                }
            }
        }
    }

    // 3. Fallback dla zalogowanego użytkownika (jeśli należy do tej organizacji)
    if (options.currentUser) {
        const currentUserIdStr = String(options.currentUser._id);
        const userOrg = options.currentUser.organization;
        if (userOrg === orgName || orgName === 'global') {
            if (!employees.some(e => String(e._id) === currentUserIdStr)) {
                const adminDoc = options.currentUser.toObject ? options.currentUser.toObject() : options.currentUser;
                employees.unshift(adminDoc);
            }
        }
    }

    // 4. Pobranie deklaracji dyspozycyjności dla wszystkich pracowników
    const availabilities = await Availability.find({
        month: monthNum,
        year: yearNum,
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
            days: mapByDay,
            rawEntries: a.entries || []
        });
    });

    return employees.map(e => {
        const isGA = e.organization === 'global';
        const baseName = `${e.meta?.first_name || ''} ${e.meta?.last_name || ''}`.trim() || e.username;
        const displayName = (isGA && orgName !== 'global') ? `${baseName} (Admin Globalny)` : baseName;
        const availData = availMap.get(String(e._id)) || null;

        return {
            _id: String(e._id),
            name: displayName,
            rawName: baseName,
            email: e.email,
            organization: e.organization,
            role: e.role,
            meta: e.meta || {},
            fte: ScheduleValidator.getEmployeeFTE(e),
            avail: availData
        };
    });
}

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

        // Employees & Availabilities for selected organization (including global admin if submitted availability)
        const employees = await getOrganizationEmployeesWithAvailability(orgName, selectedMonth, selectedYear, { currentUser: req.user });

        // Compute summary for each employee
        const employeeAvailabilities = employees.map(emp => {
            const userAvail = emp.avail;
            let availableDays = 0;
            let shiftsCount = 0;
            let unavailableDays = 0;

            if (userAvail && Array.isArray(userAvail.rawEntries)) {
                userAvail.rawEntries.forEach(e => {
                    if (e.status === 'available') availableDays++;
                    else if (e.status === 'shift' || e.status === 'custom') shiftsCount++;
                    else if (e.status === 'unavailable') unavailableDays++;
                });
            }

            return {
                _id: emp._id,
                name: emp.name,
                email: emp.email,
                hasSubmitted: !!userAvail,
                availableDays,
                shiftsCount,
                unavailableDays,
                general_note: userAvail ? userAvail.general_note : '',
                entries: userAvail ? userAvail.rawEntries : []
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

        const workingDays = getOrganizationWorkingDays(org);
        const workingDaysSet = new Set(workingDays);
        const workingDaysLabel = ORDERED_WEEKDAYS
            .filter(d => workingDaysSet.has(d))
            .map(d => POLISH_DAYS_SHORT[d])
            .join(', ') || 'Brak dni roboczych';

        // Employees with availabilities (including global admin if submitted to global or already assigned)
        const employeeList = await getOrganizationEmployeesWithAvailability(orgName, month, year, {
            currentUser: req.user,
            existingSchedule: existingSchedule
        });

        // Days calculation
        const daysInMonth = new Date(year, month, 0).getDate();
        const daysList = [];
        for (let d = 1; d <= daysInMonth; d++) {
            const dateObj = new Date(year, month - 1, d);
            const jsDay = dateObj.getDay(); // 0 is Sun, 6 is Sat
            daysList.push({
                day: d,
                date: `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                dayOfWeek: jsDay,
                dayOfWeekName: POLISH_DAYS_FULL[jsDay],
                dayOfWeekShort: POLISH_DAYS_SHORT[jsDay],
                isWeekend: jsDay === 0 || jsDay === 6,
                isWorkingDay: workingDaysSet.has(jsDay)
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
            workingDays: workingDays,
            workingDaysLabel: workingDaysLabel,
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

// Walidacja przypisania pojedynczej zmiany (API endpoint)
router.post("/admin/grafiki/waliduj-zmiane", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.status(403).json({ success: false, error: "Brak uprawnień" });
    try {
        const { month, year, schedule, day, shift, userId, organization } = req.body;
        const orgName = organization || req.user.organization;
        const employees = await getOrganizationEmployeesWithAvailability(orgName, month, year, {
            currentUser: req.user,
            schedule: schedule,
            targetUserId: userId
        });

        const result = ScheduleValidator.validateShiftAssignment({
            month: parseInt(month, 10),
            year: parseInt(year, 10),
            schedule: Array.isArray(schedule) ? schedule : [],
            employees: employees,
            day: parseInt(day, 10),
            shift: shift,
            userId: userId
        });

        res.json({
            success: true,
            canAssign: result.canAssign,
            errors: result.errors,
            warnings: result.warnings,
            infos: result.infos
        });
    } catch (err) {
        console.error("Błąd walidacji zmiany:", err);
        res.status(500).json({ success: false, error: "Wystąpił błąd podczas walidacji zmiany." });
    }
});

// Walidacja całego grafiku (API endpoint)
router.post("/admin/grafiki/waliduj", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.status(403).json({ success: false, error: "Brak uprawnień" });
    try {
        const { month, year, schedule, organization } = req.body;
        const orgName = organization || req.user.organization;
        const employees = await getOrganizationEmployeesWithAvailability(orgName, month, year, {
            currentUser: req.user,
            schedule: schedule
        });

        const result = ScheduleValidator.validateSchedule({
            month: parseInt(month, 10),
            year: parseInt(year, 10),
            schedule: Array.isArray(schedule) ? schedule : [],
            employees: employees
        });

        res.json({
            success: true,
            isValid: result.isValid,
            hasErrors: result.hasErrors,
            hasWarnings: result.hasWarnings,
            errors: result.errors,
            warnings: result.warnings,
            infos: result.infos,
            employeeResults: result.employeeResults
        });
    } catch (err) {
        console.error("Błąd walidacji grafiku:", err);
        res.status(500).json({ success: false, error: "Wystąpił błąd podczas walidacji grafiku." });
    }
});

// Automatyczne generowanie grafiku po stronie serwera (zabezpieczenie przed ominięciem walidacji)
router.post("/admin/grafiki/generuj", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.status(403).json({ success: false, error: "Brak uprawnień" });
    try {
        const { month, year, organization, demand } = req.body;
        const orgName = organization || req.user.organization;
        const employees = await getOrganizationEmployeesWithAvailability(orgName, month, year, {
            currentUser: req.user
        });

        let org = null;
        if (orgName) {
            org = await Organization.findOne({ name: orgName }).lean();
        }
        const orgShifts = (org && org.settings && Array.isArray(org.settings.shifts)) ? org.settings.shifts : [];
        const workingDays = getOrganizationWorkingDays(org);

        const result = generateSchedulePlan({
            month,
            year,
            orgShifts,
            workingDays,
            employees,
            demand
        });

        res.json({
            success: true,
            schedule: result.schedule,
            unassignedShifts: result.unassignedShifts,
            disqualifiedReasons: result.disqualifiedReasons,
            totalDemand: result.totalDemand,
            assignedTotal: result.assignedTotal,
            workingDays: result.workingDays
        });
    } catch (err) {
        console.error("Błąd generowania grafiku na serwerze:", err);
        res.status(500).json({ success: false, error: "Błąd podczas generowania grafiku na serwerze." });
    }
});

// Save / Publish schedule z pełną walidacją prawną i zabezpieczeniem współbieżności
router.post("/admin/grafiki/zapisz", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.status(403).json({ success: false, error: "Brak uprawnień" });

    try {
        const { scheduleId, organization, month, year, status, demand, schedule, lastUpdatedAt } = req.body;
        const orgName = organization || req.user.organization;

        // 1. Zabezpieczenie przed równoczesnym edytowaniem (optymistyczna blokada współbieżności)
        let existingSchedule = null;
        if (scheduleId) {
            existingSchedule = await Shifts.findById(scheduleId);
            if (!existingSchedule) {
                return res.status(404).json({ success: false, error: "Harmonogram nie został znaleziony w bazie danych." });
            }
            if (lastUpdatedAt && existingSchedule.updated_at) {
                const clientTime = new Date(lastUpdatedAt).getTime();
                const dbTime = new Date(existingSchedule.updated_at).getTime();
                if (Math.abs(dbTime - clientTime) > 1000) {
                    return res.status(409).json({
                        success: false,
                        error: "Harmonogram został w międzyczasie zmodyfikowany przez innego administratora. Odśwież stronę przed ponownym zapisem."
                    });
                }
            }
        }

        // 2. Pobranie pracowników i dyspozycyjności do walidacji backendowej
        const employees = await getOrganizationEmployeesWithAvailability(orgName, month, year, {
            currentUser: req.user,
            schedule: schedule,
            existingSchedule: existingSchedule
        });

        // 3. Uruchomienie ScheduleValidator na backendzie
        const validationResult = ScheduleValidator.validateSchedule({
            month: parseInt(month, 10),
            year: parseInt(year, 10),
            schedule: Array.isArray(schedule) ? schedule : [],
            employees: employees
        });

        // 4. Zablokowanie zapisu jeśli występują błędy krytyczne (zabezpieczenie API i publikacji)
        if (validationResult.hasErrors) {
            const isPublishing = (status === 'published');
            return res.status(400).json({
                success: false,
                error: isPublishing
                    ? "Nie można opublikować grafiku pracownikom, ponieważ zawiera on naruszenia prawa pracy (Kodeksu Pracy)."
                    : "Grafik zawiera krytyczne błędy prawne uniemożliwiające zapis.",
                errors: validationResult.errors,
                warnings: validationResult.warnings,
                infos: validationResult.infos
            });
        }

        const updateData = {
            organization: orgName,
            month: parseInt(month, 10),
            year: parseInt(year, 10),
            title: `Grafik - ${POLISH_MONTHS[parseInt(month, 10) - 1]} ${year}`,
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
            updated_at: doc.updated_at,
            warnings: validationResult.warnings,
            infos: validationResult.infos,
            message: doc.status === 'published'
                ? 'Grafik został pomyślnie opublikowany dla pracowników!'
                : 'Grafik został zapisany jako wersja robocza.'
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

router.getOrganizationEmployeesWithAvailability = getOrganizationEmployeesWithAvailability;
router.getOrganizationWorkingDays = getOrganizationWorkingDays;
router.generateSchedulePlan = generateSchedulePlan;

module.exports = router
