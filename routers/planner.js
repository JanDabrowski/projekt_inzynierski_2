const express = require("express");
const { authenticateToken } = require("../middleware/jwt");
const { User, Organization, Shifts, Availability } = require("../db");
const ScheduleValidator = require("../validators/ScheduleValidator");

const router = express.Router();

const POLISH_MONTHS = [
    'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
    'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
];
const POLISH_DAYS_SHORT = ['Nd', 'Pn', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob'];
const POLISH_DAYS_FULL = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
const ORDERED_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

function resolveOrgNameForAdmin(user, requestedOrg) {
    if (user.organization === 'global') {
        return requestedOrg || user.organization;
    }
    return user.organization;
}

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

    const userFilter = (orgName && orgName !== 'global') ? { organization: orgName } : {};
    let employees = await User.find(userFilter).lean();

    if (orgName && orgName !== 'global') {
        const globalAdmins = await User.find({ organization: 'global', role: 'admin' }).lean();
        if (globalAdmins.length > 0) {
            const globalAdminIds = globalAdmins.map(g => g._id);

            const globalAvails = await Availability.find({
                user: { $in: globalAdminIds },
                month: monthNum,
                year: yearNum
            }).lean();

            const globalAdminIdsWithAvail = new Set(globalAvails.map(a => String(a.user)));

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

            for (const ga of globalAdmins) {
                const gaIdStr = String(ga._id);
                const isAlreadyPresent = employees.some(e => String(e._id) === gaIdStr);
                if (!isAlreadyPresent && (globalAdminIdsWithAvail.has(gaIdStr) || assignedIds.has(gaIdStr))) {
                    employees.push(ga);
                }
            }
        }
    }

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

// Employee personal schedule view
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
    });
});

// Main schedules dashboard (archival schedules + employee availability)
router.get("/admin/grafiki", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.redirect("/");

    try {
        const now = new Date();
        const defaultYear = now.getFullYear();
        let nextMonth = now.getMonth() + 2;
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

        const scheduleFilter = orgName ? { organization: orgName } : {};
        const rawSchedules = await Shifts.find(scheduleFilter).sort({ year: -1, month: -1, created_at: -1 }).lean();
        const schedules = rawSchedules.map(s => ({
            ...s,
            monthName: POLISH_MONTHS[s.month - 1] || `Miesiąc ${s.month}`,
            isPublished: s.status === 'published'
        }));

        const employees = await getOrganizationEmployeesWithAvailability(orgName, selectedMonth, selectedYear, { currentUser: req.user });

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
        const isGlobalAdmin = req.user.organization === 'global';
        const scheduleId = req.query.id;
        let existingSchedule = null;
        if (scheduleId) {
            existingSchedule = await Shifts.findById(scheduleId).lean();
            if (existingSchedule && !isGlobalAdmin && existingSchedule.organization !== req.user.organization) {
                return res.redirect("/admin/grafiki");
            }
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

        const shifts = (org && org.settings && Array.isArray(org.settings.shifts))
            ? org.settings.shifts
            : [];

        const workingDays = getOrganizationWorkingDays(org);
        const workingDaysSet = new Set(workingDays);
        const workingDaysLabel = ORDERED_WEEKDAYS
            .filter(d => workingDaysSet.has(d))
            .map(d => POLISH_DAYS_SHORT[d])
            .join(', ') || 'Brak dni roboczych';

        const employeeList = await getOrganizationEmployeesWithAvailability(orgName, month, year, {
            currentUser: req.user,
            existingSchedule: existingSchedule
        });

        const daysInMonth = new Date(year, month, 0).getDate();
        const daysList = [];
        for (let d = 1; d <= daysInMonth; d++) {
            const dateObj = new Date(year, month - 1, d);
            const jsDay = dateObj.getDay();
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

// Lista kandydatów wraz z serwerową walidacją KP dla modalu przypisywania pracownika
router.post("/admin/grafiki/kandydaci", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.status(403).json({ success: false, error: "Brak uprawnień" });
    try {
        const { month, year, schedule, day, shift, organization } = req.body;
        const orgName = resolveOrgNameForAdmin(req.user, organization);
        const dayNum = parseInt(day, 10);
        const monthNum = parseInt(month, 10);
        const yearNum = parseInt(year, 10);
        const shiftName = shift ? (shift.shift_name || shift.name) : '';

        const employees = await getOrganizationEmployeesWithAvailability(orgName, monthNum, yearNum, {
            currentUser: req.user,
            schedule: schedule
        });

        const dayObj = Array.isArray(schedule)
            ? schedule.find(d => parseInt(d.day, 10) === dayNum)
            : null;
        const shiftSlot = dayObj && Array.isArray(dayObj.shifts)
            ? dayObj.shifts.find(s => (s.shift_name || s.name) === shiftName)
            : null;
        const currentAssignedIds = new Set(
            (shiftSlot && Array.isArray(shiftSlot.assigned) ? shiftSlot.assigned : [])
                .map(a => String(a.user_id || a._id || a.id))
        );

        const candidates = [];
        for (const emp of employees) {
            if (currentAssignedIds.has(String(emp._id))) continue;

            const valRes = ScheduleValidator.validateShiftAssignment({
                month: monthNum,
                year: yearNum,
                schedule: Array.isArray(schedule) ? schedule : [],
                employees: employees,
                day: dayNum,
                shift: shift,
                userId: emp._id
            });

            let availStatus = 'Brak deklaracji';
            let tagClass = 'available';
            if (emp.avail && emp.avail.days && emp.avail.days[dayNum]) {
                const dInfo = emp.avail.days[dayNum];
                const note = dInfo.note ? `("${dInfo.note}")` : '';
                if (dInfo.status === 'shift' && dInfo.shift_name === shiftName) {
                    availStatus = `Preferuje tę zmianę ${note}`;
                    tagClass = 'preferred';
                } else if (dInfo.status === 'available') {
                    availStatus = `Dostępny cały dzień ${note}`;
                    tagClass = 'available';
                } else if (dInfo.status === 'custom') {
                    availStatus = `Własne: ${dInfo.time_start}-${dInfo.time_end} ${note}`;
                    tagClass = 'available';
                } else if (dInfo.status === 'unavailable') {
                    availStatus = `Zadeklarował wolne! ${note}`;
                    tagClass = 'off';
                }
            }

            candidates.push({
                _id: emp._id,
                name: emp.name,
                email: emp.email,
                fte: emp.fte,
                canAssign: valRes.canAssign,
                errors: valRes.errors,
                warnings: valRes.warnings,
                availStatus: availStatus.trim(),
                tagClass: tagClass
            });
        }

        res.json({ success: true, candidates });
    } catch (err) {
        console.error("Błąd pobierania kandydatów:", err);
        res.status(500).json({ success: false, error: "Wystąpił błąd podczas sprawdzania kandydatów." });
    }
});

// Walidacja przypisania pojedynczej zmiany (API endpoint)
router.post("/admin/grafiki/waliduj-zmiane", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.status(403).json({ success: false, error: "Brak uprawnień" });
    try {
        const { month, year, schedule, day, shift, userId, organization } = req.body;
        const orgName = resolveOrgNameForAdmin(req.user, organization);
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
        const orgName = resolveOrgNameForAdmin(req.user, organization);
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

// Automatyczne generowanie grafiku po stronie serwera
router.post("/admin/grafiki/generuj", authenticateToken, async (req, res) => {
    if (req.user.role !== "admin") return res.status(403).json({ success: false, error: "Brak uprawnień" });
    try {
        const { month, year, organization, demand } = req.body;
        const orgName = resolveOrgNameForAdmin(req.user, organization);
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
        const isGlobalAdmin = req.user.organization === 'global';
        const orgName = resolveOrgNameForAdmin(req.user, organization);

        let existingSchedule = null;
        if (scheduleId) {
            existingSchedule = await Shifts.findById(scheduleId);
            if (!existingSchedule) {
                return res.status(404).json({ success: false, error: "Harmonogram nie został znaleziony w bazie danych." });
            }
            if (!isGlobalAdmin && existingSchedule.organization !== req.user.organization) {
                return res.status(403).json({ success: false, error: "Brak uprawnień do edycji harmonogramu innej organizacji." });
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

        const employees = await getOrganizationEmployeesWithAvailability(orgName, month, year, {
            currentUser: req.user,
            schedule: schedule,
            existingSchedule: existingSchedule
        });

        const validationResult = ScheduleValidator.validateSchedule({
            month: parseInt(month, 10),
            year: parseInt(year, 10),
            schedule: Array.isArray(schedule) ? schedule : [],
            employees: employees
        });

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
        const isGlobalAdmin = req.user.organization === 'global';
        const doc = await Shifts.findById(req.params.id);
        if (doc && (isGlobalAdmin || doc.organization === req.user.organization)) {
            await Shifts.findByIdAndDelete(req.params.id);
        }
        res.redirect("/admin/grafiki");
    } catch (err) {
        console.error("Błąd usuwania grafiku:", err);
        res.redirect("/admin/grafiki");
    }
});

router.getOrganizationEmployeesWithAvailability = getOrganizationEmployeesWithAvailability;
router.getOrganizationWorkingDays = getOrganizationWorkingDays;
router.generateSchedulePlan = generateSchedulePlan;

module.exports = router;
