/**
 * ScheduleValidator.js
 * Moduł walidacji grafiku pracy zgodny z Kodeksem Pracy w Polsce.
 * Obsługuje podstawowy system czasu pracy i 1-miesięczny okres rozliczeniowy.
 * Działa zarówno po stronie backendu (Node.js), jak i w przeglądarce (window.ScheduleValidator).
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ScheduleValidator = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /**
     * Oblicza datę Wielkanocy w danym roku (algorytm Gaussa / Meeusa)
     * @param {number} year 
     * @returns {Date}
     */
    function getEasterDate(year) {
        const a = year % 19;
        const b = Math.floor(year / 100);
        const c = year % 100;
        const d = Math.floor(b / 4);
        const e = b % 4;
        const f = Math.floor((b + 8) / 25);
        const g = Math.floor((b - f + 1) / 3);
        const h = (19 * a + b - d - g + 15) % 30;
        const i = Math.floor(c / 4);
        const k = c % 4;
        const l = (32 + 2 * e + 2 * i - h - k) % 7;
        const m = Math.floor((a + 11 * h + 22 * l) / 451);
        const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = Marzec, 4 = Kwiecień
        const day = ((h + l - 7 * m + 114) % 31) + 1;
        return new Date(year, month - 1, day);
    }

    /**
     * Zwraca listę świąt ustawowo wolnych od pracy w Polsce dla danego roku
     * (Ustawa z dnia 18 stycznia 1951 r. o dniach wolnych od pracy)
     * @param {number} year 
     * @returns {Array<{date: string, name: string, isSunday: boolean}>}
     */
    function getPolishHolidays(year) {
        const pad = (n) => String(n).padStart(2, '0');
        const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

        const holidays = [
            { date: `${year}-01-01`, name: 'Nowy Rok' },
            { date: `${year}-01-06`, name: 'Święto Trzech Króli' },
            { date: `${year}-05-01`, name: 'Święto Państwowe (Święto Pracy)' },
            { date: `${year}-05-03`, name: 'Święto Narodowe Trzeciego Maja' },
            { date: `${year}-08-15`, name: 'Wniebowzięcie Najświętszej Maryi Panny / Święto Wojska Polskiego' },
            { date: `${year}-11-01`, name: 'Wszystkich Świętych' },
            { date: `${year}-11-11`, name: 'Narodowe Święto Niepodległości' },
            { date: `${year}-12-25`, name: 'Pierwszy dzień Bożego Narodzenia' },
            { date: `${year}-12-26`, name: 'Drugi dzień Bożego Narodzenia' }
        ];

        // Ruchome święta na podstawie Wielkanocy
        const easter = getEasterDate(year);

        // Niedziela Wielkanocna
        holidays.push({ date: toDateStr(easter), name: 'Niedziela Wielkanocna' });

        // Poniedziałek Wielkanocny (Wielkanoc + 1 dzień)
        const easterMonday = new Date(easter);
        easterMonday.setDate(easter.getDate() + 1);
        holidays.push({ date: toDateStr(easterMonday), name: 'Poniedziałek Wielkanocny' });

        // Zielone Świątki (Wielkanoc + 49 dni - 7. niedziela po Wielkanocy)
        const pentecost = new Date(easter);
        pentecost.setDate(easter.getDate() + 49);
        holidays.push({ date: toDateStr(pentecost), name: 'Zielone Świątki (Zesłanie Ducha Świętego)' });

        // Boże Ciało (Wielkanoc + 60 dni - czwartek)
        const corpusChristi = new Date(easter);
        corpusChristi.setDate(easter.getDate() + 60);
        holidays.push({ date: toDateStr(corpusChristi), name: 'Boże Ciało' });

        return holidays.map(h => {
            const d = new Date(h.date + 'T00:00:00');
            return {
                date: h.date,
                name: h.name,
                isSunday: d.getDay() === 0
            };
        });
    }

    /**
     * Sprawdza, czy dana data jest świętem ustawowym w Polsce
     * @param {string} dateStr 'YYYY-MM-DD'
     * @returns {{isHoliday: boolean, name: string | null, isSunday: boolean}}
     */
    function checkPolishHoliday(dateStr) {
        const year = parseInt(dateStr.split('-')[0], 10);
        const holidays = getPolishHolidays(year);
        const holiday = holidays.find(h => h.date === dateStr);
        if (holiday) {
            return { isHoliday: true, name: holiday.name, isSunday: holiday.isSunday };
        }
        return { isHoliday: false, name: null, isSunday: false };
    }

    /**
     * Oblicza normę wymiaru czasu pracy w danym miesiącu zgodnie z art. 130 Kodeksu pracy:
     * - (40h * liczba pełnych tygodni)
     * - + (8h * liczba dni pozostałych do końca miesiąca od pn do pt)
     * - - (8h * każde święto przypadające w innym dniu niż niedziela)
     * - pomnożone przez wymiar etatu (fte)
     * @param {number} year 
     * @param {number} month 1-12
     * @param {number} [fte=1.0] wymiar etatu (np. 1.0, 0.5, 0.75)
     * @returns {{baseHours: number, fte: number, totalHours: number, maxWorkingDays: number}}
     */
    function calculateMonthlyWorkingHours(year, month, fte) {
        const fteRatio = (typeof fte === 'number' && !isNaN(fte) && fte > 0) ? fte : 1.0;
        const daysInMonth = new Date(year, month, 0).getDate();

        // Liczba pełnych 7-dniowych tygodni
        const fullWeeks = Math.floor(daysInMonth / 7);
        const baseWeekHours = fullWeeks * 40;

        // Dni wystające po pełnych tygodniach (np. dni 29, 30, 31)
        let remainingWorkingDays = 0;
        for (let d = (fullWeeks * 7) + 1; d <= daysInMonth; d++) {
            const dateObj = new Date(year, month - 1, d);
            const dayOfWeek = dateObj.getDay();
            if (dayOfWeek >= 1 && dayOfWeek <= 5) {
                remainingWorkingDays++;
            }
        }
        const remainingHours = remainingWorkingDays * 8;

        // Święta w danym miesiącu przypadające w innym dniu niż niedziela obniżają wymiar o 8h (art. 130 § 2 KP)
        const holidays = getPolishHolidays(year);
        const pad = (n) => String(n).padStart(2, '0');
        const monthPrefix = `${year}-${pad(month)}-`;
        let nonSundayHolidaysCount = 0;

        holidays.forEach(h => {
            if (h.date.startsWith(monthPrefix) && !h.isSunday) {
                nonSundayHolidaysCount++;
            }
        });

        const holidayHoursReduction = nonSundayHolidaysCount * 8;
        const fullTimeHours = baseWeekHours + remainingHours - holidayHoursReduction;
        const totalHours = Math.round(fullTimeHours * fteRatio * 10) / 10;
        const maxWorkingDays = Math.ceil(totalHours / 8);

        return {
            baseHours: fullTimeHours,
            fte: fteRatio,
            totalHours: totalHours,
            maxWorkingDays: maxWorkingDays,
            nonSundayHolidaysCount: nonSundayHolidaysCount
        };
    }

    /**
     * Parsuje czas rozpoczęcia i zakończenia zmiany z uwzględnieniem przejścia przez północ
     * @param {string} dateStr 'YYYY-MM-DD'
     * @param {string} startStr 'HH:mm'
     * @param {string} endStr 'HH:mm'
     * @returns {{startDate: Date, endDate: Date, durationHours: number, crossesMidnight: boolean, dateStr: string, startStr: string, endStr: string}}
     */
    function parseShiftTimes(dateStr, startStr, endStr) {
        const [year, month, day] = dateStr.split('-').map(Number);
        const [startH, startM] = (startStr || '00:00').split(':').map(Number);
        const [endH, endM] = (endStr || '00:00').split(':').map(Number);

        const startDate = new Date(year, month - 1, day, startH, startM, 0, 0);
        const crossesMidnight = (endH < startH) || (endH === startH && endM <= startM);

        let endDate;
        if (crossesMidnight) {
            // Zakończenie następuje następnego dnia
            endDate = new Date(year, month - 1, day + 1, endH, endM, 0, 0);
        } else {
            endDate = new Date(year, month - 1, day, endH, endM, 0, 0);
        }

        const durationMs = endDate.getTime() - startDate.getTime();
        const durationHours = Math.round((durationMs / (1000 * 60 * 60)) * 100) / 100;

        return {
            startDate,
            endDate,
            durationHours,
            crossesMidnight,
            dateStr,
            startStr,
            endStr
        };
    }

    /**
     * Oblicza liczbę godzin przypadających w porze nocnej (21:00 - 07:00) zgodnie z art. 151^7 KP
     * @param {Date} startDate 
     * @param {Date} endDate 
     * @returns {number} Liczba godzin w porze nocnej
     */
    function calculateNightHours(startDate, endDate) {
        if (!startDate || !endDate || endDate <= startDate) return 0;

        let nightMs = 0;
        // Sprawdzamy okna nocne 21:00-07:00 w dniach sąsiednich
        const startDay = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());

        // Badamy przedziały nocne dla dnia startowego oraz dnia poprzedniego i następnego
        for (let offset = -1; offset <= 2; offset++) {
            const base = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + offset);
            // Okno nocne zaczyna się o 21:00 w dniu base i kończy o 07:00 w dniu base+1
            const nightStart = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 21, 0, 0);
            const nightEnd = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 7, 0, 0);

            const overlapStart = Math.max(startDate.getTime(), nightStart.getTime());
            const overlapEnd = Math.min(endDate.getTime(), nightEnd.getTime());

            if (overlapEnd > overlapStart) {
                nightMs += (overlapEnd - overlapStart);
            }
        }

        return Math.round((nightMs / (1000 * 60 * 60)) * 100) / 100;
    }

    /**
     * Informacja o przerwach w pracy na podstawie art. 134 Kodeksu pracy:
     * - Co najmniej 6 godzin pracy -> minimum 15 minut przerwy
     * - Ponad 9 godzin pracy -> dodatkowa przerwa co najmniej 15 minut (łącznie 30 min)
     * - Ponad 16 godzin pracy -> kolejna przerwa co najmniej 15 minut (łącznie 45 min)
     * @param {number} durationHours 
     * @returns {{breakMinutes: number, breakCount: number, message: string}}
     */
    function getRequiredBreaks(durationHours) {
        if (durationHours > 16) {
            return {
                breakMinutes: 45,
                breakCount: 3,
                message: 'Pracownikowi przysługują 3 przerwy w pracy po co najmniej 15 minut (łącznie 45 minut), wliczane do czasu pracy (art. 134 KP).'
            };
        }
        if (durationHours > 9) {
            return {
                breakMinutes: 30,
                breakCount: 2,
                message: 'Pracownikowi przysługują 2 przerwy w pracy po co najmniej 15 minut (łącznie 30 minut), wliczane do czasu pracy (art. 134 KP).'
            };
        }
        if (durationHours >= 6) {
            return {
                breakMinutes: 15,
                breakCount: 1,
                message: 'Pracownikowi przysługuje przerwa w pracy trwająca co najmniej 15 minut, wliczana do czasu pracy (art. 134 KP).'
            };
        }
        return {
            breakMinutes: 0,
            breakCount: 0,
            message: 'Dobowy czas pracy nie przekracza 6 godzin - brak obowiązku zapewnienia 15-minutowej przerwy wliczanej do czasu pracy (art. 134 KP).'
        };
    }

    /**
     * Sprawdza, czy dany pracownik ma w wybranym dniu zatwierdzoną nieobecność (urlop, L4 itp.)
     * @param {Object} employee 
     * @param {string} dateStr 'YYYY-MM-DD'
     * @param {number} day 1-31
     * @returns {{isAbsent: boolean, type: string, reason: string}}
     */
    function checkEmployeeAbsence(employee, dateStr, day) {
        if (!employee) return { isAbsent: false, type: '', reason: '' };

        // 1. Sprawdzenie w meta.absences lub absences
        const absences = employee.absences || (employee.meta && employee.meta.absences) || [];
        if (Array.isArray(absences)) {
            for (const abs of absences) {
                if (abs.status && abs.status !== 'approved' && abs.status !== 'zatwierdzony') {
                    continue;
                }
                if (abs.date && abs.date === dateStr) {
                    return {
                        isAbsent: true,
                        type: abs.type || 'urlop',
                        reason: `Zatwierdzona nieobecność (${abs.type || 'urlop'}) w dniu ${dateStr}`
                    };
                }
                if (abs.start_date && abs.end_date && dateStr >= abs.start_date && dateStr <= abs.end_date) {
                    return {
                        isAbsent: true,
                        type: abs.type || 'urlop',
                        reason: `Zatwierdzona nieobecność (${abs.type || 'urlop'}) w okresie ${abs.start_date} - ${abs.end_date}`
                    };
                }
            }
        }

        // 2. Sprawdzenie w zadeklarowanej dyspozycyjności z dopiskiem urlopu
        if (employee.avail && employee.avail.days && employee.avail.days[day]) {
            const d = employee.avail.days[day];
            const note = (d.note || '').toLowerCase();
            const isExplicitLeave = (d.status === 'vacation' || d.status === 'leave' || d.status === 'urlop');
            const noteMentionsLeave = note.includes('urlop') || note.includes('vacation') || note.includes('l4') || note.includes('zwolnienie') || note.includes('nieobecn');

            if (isExplicitLeave || (d.status === 'unavailable' && noteMentionsLeave)) {
                return {
                    isAbsent: true,
                    type: 'urlop',
                    reason: `Zatwierdzony urlop / nieobecność pracownika (${d.note || 'Urlop'}) w dniu ${dateStr}`
                };
            }
        }

        return { isAbsent: false, type: '', reason: '' };
    }

    /**
     * Sprawdza zadeklarowaną dyspozycyjność pracownika w danym dniu
     * @param {Object} employee 
     * @param {number} day 1-31
     * @param {string} dateStr 
     * @param {string} startStr 
     * @param {string} endStr 
     * @returns {{isAllowed: boolean, isUnavailable: boolean, message: string}}
     */
    function checkEmployeeAvailability(employee, day, dateStr, startStr, endStr) {
        if (!employee || !employee.avail || !employee.avail.days || !employee.avail.days[day]) {
            return { isAllowed: true, isUnavailable: false, message: '' };
        }

        const d = employee.avail.days[day];
        if (d.status === 'unavailable') {
            return {
                isAllowed: false,
                isUnavailable: true,
                message: `Pracownik zadeklarował brak dyspozycyjności w dniu ${dateStr}${d.note ? ' ("' + d.note + '")' : ''}.`
            };
        }

        if (d.status === 'custom' && d.time_start && d.time_end) {
            // Sprawdzenie, czy godziny zmiany mieszczą się w zadeklarowanym oknie custom
            if (startStr < d.time_start || endStr > d.time_end) {
                return {
                    isAllowed: false,
                    isUnavailable: false,
                    message: `Godziny zmiany (${startStr}–${endStr}) wykraczają poza zadeklarowaną dyspozycyjność pracownika (${d.time_start}–${d.time_end}) w dniu ${dateStr}.`
                };
            }
        }

        return { isAllowed: true, isUnavailable: false, message: '' };
    }

    /**
     * Pobiera wymiar etatu pracownika (domyślnie 1.0)
     * @param {Object} employee 
     * @returns {number}
     */
    function getEmployeeFTE(employee) {
        if (!employee) return 1.0;
        if (typeof employee.fte === 'number' && !isNaN(employee.fte) && employee.fte > 0) {
            return employee.fte;
        }
        if (employee.meta && typeof employee.meta.fte === 'number' && !isNaN(employee.meta.fte) && employee.meta.fte > 0) {
            return employee.meta.fte;
        }
        if (employee.meta && typeof employee.meta.fte === 'string') {
            const parsed = parseFloat(employee.meta.fte);
            if (!isNaN(parsed) && parsed > 0) return parsed;
        }
        return 1.0;
    }

    /**
     * Waliduje przypisania dla konkretnego pracownika w całym harmonogramie
     * @param {Object} params
     * @param {number} params.year
     * @param {number} params.month
     * @param {Array} params.schedule
     * @param {Object} params.employee
     * @returns {{errors: Array, warnings: Array, infos: Array, stats: Object}}
     */
    function validateEmployeeSchedule({ year, month, schedule, employee }) {
        const errors = [];
        const warnings = [];
        const infos = [];

        const empId = String(employee._id || employee.id);
        const empName = `${employee.meta?.first_name || ''} ${employee.meta?.last_name || ''}`.trim() || employee.name || employee.username || 'Pracownik';
        const fte = getEmployeeFTE(employee);

        // Obliczenie miesięcznego wymiaru czasu pracy dla pracownika wg art. 130 KP
        const monthlyNorm = calculateMonthlyWorkingHours(year, month, fte);

        // Zbieramy wszystkie zmiany przypisane do tego pracownika w miesiącu
        const assignedShifts = [];

        if (Array.isArray(schedule)) {
            schedule.forEach(dayItem => {
                const day = dayItem.day;
                const dateStr = dayItem.date || `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

                if (Array.isArray(dayItem.shifts)) {
                    dayItem.shifts.forEach(shift => {
                        const isAssigned = Array.isArray(shift.assigned) && shift.assigned.some(u => String(u.user_id || u._id || u.id) === empId);
                        if (isAssigned) {
                            const parsed = parseShiftTimes(dateStr, shift.start, shift.end);
                            assignedShifts.push({
                                ...parsed,
                                shiftName: shift.shift_name || shift.name || 'Zmiana',
                                day: day,
                                dateStr: dateStr
                            });
                        }
                    });
                }
            });
        }

        // Sortowanie chronologiczne po dacie rozpoczęcia zmiany
        assignedShifts.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

        // 1. Walidacja każdej pojedynczej zmiany
        let totalMonthlyHours = 0;
        const workedDaysSet = new Set();
        const workedSundaysSet = new Set();
        let totalNightHours = 0;

        assignedShifts.forEach((shift, index) => {
            totalMonthlyHours += shift.durationHours;
            workedDaysSet.add(shift.dateStr);

            // A. Czas pracy na dobę (Maksymalnie 8 godzin w systemie podstawowym - art. 129 § 1 KP)
            if (shift.durationHours > 8) {
                errors.push({
                    type: 'error',
                    code: 'DAILY_HOURS_EXCEEDED',
                    message: `Czas pracy na dobę przekracza 8 godzin (wynosi ${shift.durationHours}h) w dniu ${shift.dateStr} dla zmiany "${shift.shiftName}". W podstawowym systemie czasu pracy maksymalny dobowy czas pracy wynosi 8 godzin (art. 129 § 1 KP).`,
                    employeeId: empId,
                    employeeName: empName,
                    day: shift.day,
                    date: shift.dateStr,
                    shiftName: shift.shiftName
                });
            }

            // B. Przerwy zgodnie z art. 134 KP
            const breakInfo = getRequiredBreaks(shift.durationHours);
            if (breakInfo.breakMinutes > 0) {
                infos.push({
                    type: 'info',
                    code: 'MANDATORY_BREAK',
                    message: `Dla zmiany "${shift.shiftName}" (${shift.durationHours}h) w dniu ${shift.dateStr}: ${breakInfo.message}`,
                    employeeId: empId,
                    employeeName: empName,
                    day: shift.day,
                    date: shift.dateStr,
                    shiftName: shift.shiftName
                });
            }

            // C. Praca w nocy (21:00 - 07:00)
            const nightHours = calculateNightHours(shift.startDate, shift.endDate);
            if (nightHours > 0) {
                totalNightHours += nightHours;
                infos.push({
                    type: 'info',
                    code: 'NIGHT_WORK_HOURS',
                    message: `Zmiana "${shift.shiftName}" w dniu ${shift.dateStr} obejmuje ${nightHours}h pracy w porze nocnej (21:00–07:00). Pracownikowi przysługuje dodatek za pracę w nocy (art. 151^8 KP).`,
                    employeeId: empId,
                    employeeName: empName,
                    day: shift.day,
                    date: shift.dateStr,
                    shiftName: shift.shiftName
                });

                if (nightHours >= 3) {
                    warnings.push({
                        type: 'warning',
                        code: 'NIGHT_WORKER_RESTRICTION',
                        message: `Pracownik wykonuje ${nightHours}h pracy w porze nocnej w dniu ${shift.dateStr} (status pracownika pracującego w nocy, art. 151^7 § 3 KP). Czas pracy nie może przekraczać 8h na dobę w pracach niebezpiecznych lub związanych ze szczególnym wysiłkiem.`,
                        employeeId: empId,
                        employeeName: empName,
                        day: shift.day,
                        date: shift.dateStr,
                        shiftName: shift.shiftName
                    });
                }
            }

            // D. Nieobecności (Brak zmian podczas zatwierdzonych nieobecności)
            const absence = checkEmployeeAbsence(employee, shift.dateStr, shift.day);
            if (absence.isAbsent) {
                errors.push({
                    type: 'error',
                    code: 'ABSENCE_CONFLICT',
                    message: `Pracownik posiada zatwierdzony urlop w wybranym terminie (${shift.dateStr}). ${absence.reason}.`,
                    employeeId: empId,
                    employeeName: empName,
                    day: shift.day,
                    date: shift.dateStr,
                    shiftName: shift.shiftName
                });
            }

            // E. Dyspozycyjność (Zgodna z obowiązkową dostępnością)
            if (!absence.isAbsent) {
                const availCheck = checkEmployeeAvailability(employee, shift.day, shift.dateStr, shift.startStr, shift.endStr);
                if (!availCheck.isAllowed) {
                    errors.push({
                        type: 'error',
                        code: 'AVAILABILITY_CONFLICT',
                        message: availCheck.message,
                        employeeId: empId,
                        employeeName: empName,
                        day: shift.day,
                        date: shift.dateStr,
                        shiftName: shift.shiftName
                    });
                }
            }

            // F. Praca w niedzielę i święto
            const dayOfWeek = shift.startDate.getDay();
            if (dayOfWeek === 0) {
                workedSundaysSet.add(shift.dateStr);
                warnings.push({
                    type: 'warning',
                    code: 'SUNDAY_WORK',
                    message: `Praca w niedzielę (${shift.dateStr}): dozwolona wyłącznie w przypadkach określonych w art. 151^10 KP. Wymaga zapewnienia innego dnia wolnego od pracy (art. 151^11 KP) oraz co najmniej jednej wolnej niedzieli na 4 tygodnie (art. 151^12 KP).`,
                    employeeId: empId,
                    employeeName: empName,
                    day: shift.day,
                    date: shift.dateStr,
                    shiftName: shift.shiftName
                });
            }

            const holiday = checkPolishHoliday(shift.dateStr);
            if (holiday.isHoliday) {
                warnings.push({
                    type: 'warning',
                    code: 'HOLIDAY_WORK',
                    message: `Praca w święto (${shift.dateStr} - ${holiday.name}): dozwolona wyłącznie w przypadkach określonych w art. 151^10 KP. Pracodawca ma obowiązek zapewnić inny dzień wolny od pracy (art. 151^11 KP).`,
                    employeeId: empId,
                    employeeName: empName,
                    day: shift.day,
                    date: shift.dateStr,
                    shiftName: shift.shiftName
                });
            }
        });

        // 2. Walidacja relacji między kolejnymi zmianami (Odpoczynek dobowy 11h, Nakładanie zmian, Doba pracownicza)
        for (let i = 0; i < assignedShifts.length - 1; i++) {
            const current = assignedShifts[i];
            const next = assignedShifts[i + 1];

            // A. Nakładanie się zmian
            if (next.startDate.getTime() < current.endDate.getTime()) {
                errors.push({
                    type: 'error',
                    code: 'SHIFT_OVERLAP',
                    message: `Zmiana nakłada się na inną zmianę pracownika: "${current.shiftName}" (${current.dateStr} ${current.startStr}–${current.endStr}) oraz "${next.shiftName}" (${next.dateStr} ${next.startStr}–${next.endStr}).`,
                    employeeId: empId,
                    employeeName: empName,
                    day: next.day,
                    date: next.dateStr,
                    shiftName: next.shiftName
                });
            } else {
                // B. Odpoczynek dobowy (Minimum 11 godzin nieprzerwanego odpoczynku - art. 132 § 1 KP)
                const restMs = next.startDate.getTime() - current.endDate.getTime();
                const restHours = Math.round((restMs / (1000 * 60 * 60)) * 10) / 10;

                // Sprawdzamy, czy kolejna zmiana rozpoczyna się w ciągu 24h od końca poprzedniej lub w kolejnej dobie
                if (restHours < 11) {
                    errors.push({
                        type: 'error',
                        code: 'DAILY_REST_VIOLATION',
                        message: `Nie można przypisać zmiany. Odpoczynek dobowy wynosi ${restHours} godzin, wymagane minimum to 11 godzin (art. 132 KP) pomiędzy zmianą "${current.shiftName}" (${current.dateStr} ${current.startStr}–${current.endStr}) a "${next.shiftName}" (${next.dateStr} ${next.startStr}–${next.endStr}).`,
                        employeeId: empId,
                        employeeName: empName,
                        day: next.day,
                        date: next.dateStr,
                        shiftName: next.shiftName,
                        actualRest: restHours,
                        requiredRest: 11
                    });
                }
            }

            // C. Sprawdzenie czasu pracy w dobie pracowniczej (24 godziny od rozpoczęcia danej zmiany)
            // Jeśli kolejna zmiana zaczyna się w ciągu 24h od rozpoczęcia zmiany bieżącej:
            const hoursFromCurrentStart = (next.startDate.getTime() - current.startDate.getTime()) / (1000 * 60 * 60);
            if (hoursFromCurrentStart < 24) {
                const combinedHours = current.durationHours + next.durationHours;
                if (combinedHours > 8) {
                    errors.push({
                        type: 'error',
                        code: 'WORKDAY_24H_HOURS_EXCEEDED',
                        message: `Łączny czas pracy w dobie pracowniczej (24h od ${current.dateStr} ${current.startStr}) wynosi ${combinedHours}h i przekracza dopuszczalne 8 godzin w podstawowym systemie czasu pracy (art. 128 § 3 pkt 1 KP).`,
                        employeeId: empId,
                        employeeName: empName,
                        day: next.day,
                        date: next.dateStr,
                        shiftName: next.shiftName
                    });
                }
            }
        }

        // 3. Odpoczynek tygodniowy (Minimum 35 godzin nieprzerwanego odpoczynku - art. 133 § 1 KP)
        // W 1-miesięcznym okresie rozliczeniowym analizujemy 7-dniowe okresy rozliczeniowe
        const daysInMonth = new Date(year, month, 0).getDate();
        const numWeeks = Math.ceil(daysInMonth / 7);

        for (let w = 0; w < numWeeks; w++) {
            const weekStartDay = w * 7 + 1;
            const weekEndDay = Math.min((w + 1) * 7, daysInMonth);
            const weekStart = new Date(year, month - 1, weekStartDay, 0, 0, 0);
            const weekEnd = new Date(year, month - 1, weekEndDay, 23, 59, 59);

            // Pobieramy zmiany przypadające na ten tydzień (wraz z przyległymi)
            const weekShifts = assignedShifts.filter(s => {
                return (s.startDate <= weekEnd && s.endDate >= weekStart);
            });

            if (weekShifts.length > 0) {
                // Obliczamy najdłuższy nieprzerwany odpoczynek w tygodniu
                let maxContinuousRestHours = 0;

                // Odpoczynek przed pierwszą zmianą w tygodniu
                const firstShift = weekShifts[0];
                const restBeforeMs = firstShift.startDate.getTime() - weekStart.getTime();
                if (restBeforeMs > 0) {
                    maxContinuousRestHours = Math.max(maxContinuousRestHours, restBeforeMs / (1000 * 60 * 60));
                }

                // Odpoczynki między zmianami w tygodniu
                for (let k = 0; k < weekShifts.length - 1; k++) {
                    const rMs = weekShifts[k + 1].startDate.getTime() - weekShifts[k].endDate.getTime();
                    if (rMs > 0) {
                        maxContinuousRestHours = Math.max(maxContinuousRestHours, rMs / (1000 * 60 * 60));
                    }
                }

                // Odpoczynek po ostatniej zmianie w tygodniu
                const lastShift = weekShifts[weekShifts.length - 1];
                const restAfterMs = weekEnd.getTime() - lastShift.endDate.getTime();
                if (restAfterMs > 0) {
                    maxContinuousRestHours = Math.max(maxContinuousRestHours, restAfterMs / (1000 * 60 * 60));
                }

                // Jeśli tydzień ma 7 dni i pracownik pracował tak intensywnie, że nie miał 35h odpoczynku
                if ((weekEndDay - weekStartDay + 1) === 7 && maxContinuousRestHours < 35) {
                    errors.push({
                        type: 'error',
                        code: 'WEEKLY_REST_VIOLATION',
                        message: `Brak wymaganego 35-godzinnego odpoczynku tygodniowego (art. 133 § 1 KP) w okresie dni ${weekStartDay}–${weekEndDay}. Najdłuższy ciągły odpoczynek wyniósł ${Math.round(maxContinuousRestHours * 10) / 10}h.`,
                        employeeId: empId,
                        employeeName: empName,
                        actualRest: Math.round(maxContinuousRestHours * 10) / 10,
                        requiredRest: 35
                    });
                }
            }
        }

        // 4. Miesięczny wymiar czasu pracy (art. 130 KP) i zakaz planowania nadgodzin
        totalMonthlyHours = Math.round(totalMonthlyHours * 100) / 100;
        if (totalMonthlyHours > monthlyNorm.totalHours) {
            errors.push({
                type: 'error',
                code: 'MONTHLY_HOURS_EXCEEDED',
                message: `Przekroczono miesięczny wymiar czasu pracy dla pracownika ${empName}: zaplanowano ${totalMonthlyHours}h, dopuszczalny wymiar wynosi ${monthlyNorm.totalHours}h (etat: ${fte}). Nadgodziny są niedozwolone w tworzonym grafiku.`,
                employeeId: empId,
                employeeName: empName,
                plannedHours: totalMonthlyHours,
                maxAllowedHours: monthlyNorm.totalHours,
                fte: fte
            });
        }

        // 5. Tydzień pracy: Przeciętnie 5 dni w tygodniu (art. 129 § 1 KP)
        const workingDaysCount = workedDaysSet.size;
        if (workingDaysCount > monthlyNorm.maxWorkingDays) {
            errors.push({
                type: 'error',
                code: 'FIVE_DAY_WEEK_EXCEEDED',
                message: `Przekroczono dopuszczalną liczbę dni pracy w miesiącu dla pracownika ${empName}: zaplanowano ${workingDaysCount} dni pracy, dopuszczalna norma wynosi ${monthlyNorm.maxWorkingDays} dni (zasada przeciętnie 5-dniowego tygodnia pracy, art. 129 § 1 KP).`,
                employeeId: empId,
                employeeName: empName,
                plannedDays: workingDaysCount,
                maxAllowedDays: monthlyNorm.maxWorkingDays
            });
        }

        // 6. Zasada co najmniej 1 wolnej niedzieli na 4 tygodnie (art. 151^12 KP)
        // Liczymy wszystkie niedziele w miesiącu
        const allSundays = [];
        for (let d = 1; d <= daysInMonth; d++) {
            const dateObj = new Date(year, month - 1, d);
            if (dateObj.getDay() === 0) {
                const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                allSundays.push(dateStr);
            }
        }

        if (allSundays.length >= 4) {
            const workedAllSundays = allSundays.every(sunDate => workedSundaysSet.has(sunDate));
            if (workedAllSundays) {
                errors.push({
                    type: 'error',
                    code: 'FREE_SUNDAY_VIOLATION',
                    message: `Naruszenie art. 151^12 KP dla pracownika ${empName}: pracownik pracujący w niedziele musi korzystać co najmniej raz na 4 tygodnie z niedzieli wolnej od pracy. Zaplanowano pracę we wszystkie niedziele w miesiącu (${allSundays.length} niedziel).`,
                    employeeId: empId,
                    employeeName: empName
                });
            }
        }

        return {
            employeeId: empId,
            employeeName: empName,
            fte: fte,
            monthlyNorm: monthlyNorm,
            totalPlannedHours: totalMonthlyHours,
            workingDaysCount: workingDaysCount,
            totalNightHours: totalNightHours,
            errors: errors,
            warnings: warnings,
            infos: infos,
            isValid: errors.length === 0
        };
    }

    /**
     * Główna funkcja walidująca cały harmonogram (wszyscy pracownicy)
     * @param {Object} params
     * @param {number} params.month 1-12
     * @param {number} params.year e.g. 2026
     * @param {Array} params.schedule Tablica dni z obiektami zmian
     * @param {Array} params.employees Tablica pracowników
     * @param {Object} [params.organizationSettings]
     * @returns {{isValid: boolean, errors: Array, warnings: Array, infos: Array, employeeResults: Object}}
     */
    function validateSchedule({ month, year, schedule, employees, organizationSettings }) {
        const allErrors = [];
        const allWarnings = [];
        const allInfos = [];
        const employeeResults = {};

        const employeeList = Array.isArray(employees) ? employees : [];

        employeeList.forEach(emp => {
            const res = validateEmployeeSchedule({
                year: parseInt(year, 10),
                month: parseInt(month, 10),
                schedule: schedule,
                employee: emp
            });

            employeeResults[res.employeeId] = res;
            allErrors.push(...res.errors);
            allWarnings.push(...res.warnings);
            allInfos.push(...res.infos);
        });

        return {
            isValid: allErrors.length === 0,
            hasErrors: allErrors.length > 0,
            hasWarnings: allWarnings.length > 0,
            errors: allErrors,
            warnings: allWarnings,
            infos: allInfos,
            employeeResults: employeeResults
        };
    }

    /**
     * Walidacja pojedynczego przydziału zmiany przed jej dodaniem lub edycją
     * Przydatne dla natychmiastowej reakcji UI i blokowania niepoprawnej operacji
     * @param {Object} params
     * @param {number} params.month
     * @param {number} params.year
     * @param {Array} params.schedule Bieżący stan harmonogramu
     * @param {Array} params.employees Lista pracowników
     * @param {number} params.day Dzień miesiąca
     * @param {Object} params.shift Obiekt zmiany { name/shift_name, start, end }
     * @param {string} params.userId Id pracownika do przypisania
     * @returns {{canAssign: boolean, errors: Array, warnings: Array, infos: Array}}
     */
    function validateShiftAssignment({ month, year, schedule, employees, day, shift, userId }) {
        const targetUserId = String(userId);
        const employee = (employees || []).find(e => String(e._id || e.id) === targetUserId);
        if (!employee) {
            return {
                canAssign: false,
                errors: [{ type: 'error', code: 'USER_NOT_FOUND', message: 'Nie odnaleziono wybranego pracownika w bazie danych.' }],
                warnings: [],
                infos: []
            };
        }

        // Klonujemy harmonogram i dodajemy proponowaną zmianę
        const clonedSchedule = JSON.parse(JSON.stringify(schedule || []));
        let dayObj = clonedSchedule.find(d => parseInt(d.day, 10) === parseInt(day, 10));

        if (!dayObj) {
            const pad = (n) => String(n).padStart(2, '0');
            dayObj = {
                day: parseInt(day, 10),
                date: `${year}-${pad(month)}-${pad(day)}`,
                shifts: []
            };
            clonedSchedule.push(dayObj);
        }

        const shiftName = shift.shift_name || shift.name;
        let shiftObj = (dayObj.shifts || []).find(s => (s.shift_name || s.name) === shiftName);

        if (!shiftObj) {
            shiftObj = {
                shift_name: shiftName,
                start: shift.start,
                end: shift.end,
                assigned: []
            };
            dayObj.shifts.push(shiftObj);
        }

        if (!Array.isArray(shiftObj.assigned)) {
            shiftObj.assigned = [];
        }

        // Dodajemy pracownika, jeśli jeszcze nie jest przypisany do tej zmiany
        if (!shiftObj.assigned.some(u => String(u.user_id || u._id || u.id) === targetUserId)) {
            shiftObj.assigned.push({
                user_id: targetUserId,
                name: `${employee.meta?.first_name || ''} ${employee.meta?.last_name || ''}`.trim() || employee.name || employee.username
            });
        }

        // Walidujemy tylko tego pracownika w zaktualizowanym harmonogramie
        const res = validateEmployeeSchedule({
            year: parseInt(year, 10),
            month: parseInt(month, 10),
            schedule: clonedSchedule,
            employee: employee
        });

        return {
            canAssign: res.isValid,
            errors: res.errors,
            warnings: res.warnings,
            infos: res.infos,
            employeeName: res.employeeName
        };
    }

    return {
        getEasterDate,
        getPolishHolidays,
        checkPolishHoliday,
        calculateMonthlyWorkingHours,
        parseShiftTimes,
        calculateNightHours,
        getRequiredBreaks,
        checkEmployeeAbsence,
        checkEmployeeAvailability,
        getEmployeeFTE,
        validateEmployeeSchedule,
        validateSchedule,
        validateShiftAssignment
    };
});
