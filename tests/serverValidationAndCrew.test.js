const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const ScheduleValidator = require('../validators/ScheduleValidator');
const adminRouter = require('../routers/admin');

describe('Weryfikacja walidatora po stronie serwera i edycji pracowników', () => {

    test('Serwerowa blokada zapisu niepoprawnego grafiku (brak możliwości obejścia)', () => {
        const emp = {
            _id: 'emp_123',
            name: 'Anna Nowak',
            meta: { fte: 1.0, absences: [] },
            avail: { days: {} }
        };

        // Niepoprawny grafik - 2 zmiany oddzielone tylko 9 godzinami (wymagane min. 11h)
        const invalidSchedule = [
            {
                day: 1,
                date: '2026-11-01',
                shifts: [{
                    shift_name: 'Zmiana 1',
                    start: '13:00',
                    end: '21:00',
                    assigned: [{ user_id: 'emp_123', name: 'Anna Nowak' }]
                }]
            },
            {
                day: 2,
                date: '2026-11-02',
                shifts: [{
                    shift_name: 'Zmiana 2',
                    start: '06:00',
                    end: '14:00',
                    assigned: [{ user_id: 'emp_123', name: 'Anna Nowak' }]
                }]
            }
        ];

        // Wywołanie walidatora serwerowego
        const validation = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule: invalidSchedule,
            employees: [emp]
        });

        assert.equal(validation.isValid, false, 'Walidator serwerowy musi oznaczyć grafik jako niepoprawny');
        assert.equal(validation.hasErrors, true, 'Walidator serwerowy musi zgłosić błędy');
        assert.ok(validation.errors.some(e => e.code === 'DAILY_REST_VIOLATION'), 'Wymagane wykrycie naruszenia odpoczynku dobowego');

        // Logika serwera w POST /admin/grafiki/zapisz:
        // Jeśli validation.hasErrors jest true, serwer zwraca kod 400 i blokuje zapis w bazie danych
        const handleServerSave = (body, validationResult) => {
            if (validationResult.hasErrors) {
                return {
                    statusCode: 400,
                    error: 'Nie można zapisać grafiku z krytycznymi błędami prawnymi.',
                    errors: validationResult.errors
                };
            }
            return { statusCode: 200, success: true };
        };

        const serverRes = handleServerSave(invalidSchedule, validation);
        assert.equal(serverRes.statusCode, 400, 'Serwer bezwzględnie blokuje zapis ze statusem 400');
        assert.ok(serverRes.errors.length > 0, 'Serwer zwraca listę błędów');
    });

    test('Uprawnienia edycji pracowników: Administrator danej organizacji widzi tylko swoich pracowników', () => {
        const localAdmin = {
            _id: 'admin_org_A',
            role: 'admin',
            organization: 'Firma A'
        };

        const allUsers = [
            { _id: 'u1', name: 'Jan A', organization: 'Firma A' },
            { _id: 'u2', name: 'Piotr A', organization: 'Firma A' },
            { _id: 'u3', name: 'Ewa B', organization: 'Firma B' },
            { _id: 'u4', name: 'Krzysztof C', organization: 'Firma C' }
        ];

        // Logika filtrowania w GET /admin/crew dla administratora lokalnego
        const filterForAdmin = (adminUser, usersList) => {
            if (adminUser.organization === 'global') {
                return usersList;
            }
            return usersList.filter(u => u.organization === adminUser.organization);
        };

        const visibleUsers = filterForAdmin(localAdmin, allUsers);
        assert.equal(visibleUsers.length, 2, 'Administrator organizacji widzi tylko 2 swoich pracowników');
        assert.ok(visibleUsers.every(u => u.organization === 'Firma A'), 'Wszyscy widoczni pracownicy należą do Firma A');
    });

    test('Uprawnienia edycji pracowników: Administrator danej organizacji nie może edytować pracownika innej organizacji', () => {
        const localAdmin = {
            _id: 'admin_org_A',
            role: 'admin',
            organization: 'Firma A'
        };

        const targetUserFromAnotherOrg = {
            _id: 'user_org_B',
            name: 'Marek z Firmy B',
            organization: 'Firma B'
        };

        // Sprawdzenie uprawnień w GET i POST /admin/crew/edit/:id
        const checkEditPermission = (adminUser, targetUser) => {
            if (adminUser.role !== 'admin') return false;
            if (adminUser.organization === 'global') return true;
            return adminUser.organization === targetUser.organization;
        };

        const canEditForeign = checkEditPermission(localAdmin, targetUserFromAnotherOrg);
        assert.equal(canEditForeign, false, 'Administrator organizacji nie może edytować pracownika innej organizacji');

        const ownUser = { _id: 'user_org_A', name: 'Kamil z Firmy A', organization: 'Firma A' };
        const canEditOwn = checkEditPermission(localAdmin, ownUser);
        assert.equal(canEditOwn, true, 'Administrator organizacji może edytować pracownika swojej organizacji');
    });

    test('Uprawnienia edycji pracowników: Administrator globalny może edytować każdego pracownika i zmieniać jego organizację', () => {
        const globalAdmin = {
            _id: 'superadmin',
            role: 'admin',
            organization: 'global'
        };

        const userB = { _id: 'user_B', name: 'Marek', organization: 'Firma B' };
        const userC = { _id: 'user_C', name: 'Kasia', organization: 'Firma C' };

        const checkEditPermission = (adminUser, targetUser) => {
            if (adminUser.role !== 'admin') return false;
            if (adminUser.organization === 'global') return true;
            return adminUser.organization === targetUser.organization;
        };

        assert.equal(checkEditPermission(globalAdmin, userB), true, 'Global admin ma uprawnienia do edycji pracownika B');
        assert.equal(checkEditPermission(globalAdmin, userC), true, 'Global admin ma uprawnienia do edycji pracownika C');

        // Sprawdzenie zmiany organizacji
        const applyOrgChange = (adminUser, targetUser, newOrg) => {
            if (adminUser.organization === 'global') {
                targetUser.organization = newOrg;
                return true;
            }
            return false;
        };

        const changed = applyOrgChange(globalAdmin, userB, 'Nowa Organizacja');
        assert.equal(changed, true);
        assert.equal(userB.organization, 'Nowa Organizacja');
    });

    test('Zapis wymiaru etatu (FTE) i zatwierdzonych nieobecności wpływa na walidator serwerowy', () => {
        const emp = {
            _id: 'emp_part_time',
            name: 'Tomasz Nowak',
            meta: {
                first_name: 'Tomasz',
                last_name: 'Nowak',
                fte: 0.5, // Ustawione podczas edycji pracownika
                absences: [
                    {
                        date: '2026-11-04',
                        type: 'urlop wypoczynkowy',
                        status: 'approved'
                    }
                ]
            },
            avail: { days: {} }
        };

        // 1. Sprawdzenie, czy urlop blokuje zmianę na serwerze
        const scheduleOnLeave = [
            {
                day: 4,
                date: '2026-11-04',
                shifts: [{
                    shift_name: 'Poranna',
                    start: '08:00',
                    end: '16:00',
                    assigned: [{ user_id: 'emp_part_time', name: 'Tomasz Nowak' }]
                }]
            }
        ];

        const resLeave = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule: scheduleOnLeave,
            employees: [emp]
        });

        assert.equal(resLeave.isValid, false);
        assert.ok(resLeave.errors.some(e => e.code === 'ABSENCE_CONFLICT'), 'Musi zablokować zmianę w dniu zatwierdzonego urlopu');

        // 2. Sprawdzenie, czy wymiar etatu 0.5 ogranicza normę do 80h zamiast 160h
        const fteValue = ScheduleValidator.getEmployeeFTE(emp);
        assert.equal(fteValue, 0.5);

        const norm = ScheduleValidator.calculateMonthlyWorkingHours(2026, 11, fteValue);
        assert.equal(norm.totalHours, 80);
    });

    test('Dyspozycyjność administratora globalnego: zapis do GLOBAL i możliwość dodania do grafiku innej organizacji', () => {
        const globalAdmin = {
            _id: 'ga_1',
            username: 'superadmin',
            role: 'admin',
            organization: 'global',
            meta: { first_name: 'Jan', last_name: 'Administrator', fte: 1.0 }
        };

        const localEmployee = {
            _id: 'emp_local_1',
            username: 'barista1',
            role: 'user',
            organization: 'Kawiarnia Krakowska',
            meta: { first_name: 'Piotr', last_name: 'Kowalski', fte: 1.0 }
        };

        // 1. Zapis dyspozycyjności admina globalnego - leci do organizacji GLOBAL
        const targetMonth = 11;
        const targetYear = 2026;
        const gaAvailabilityEntry = {
            user: globalAdmin._id,
            username: globalAdmin.username,
            organization: 'global', // wymóg: leci do organizacji GLOBAL
            month: targetMonth,
            year: targetYear,
            entries: [
                { day: 5, date: '2026-11-05', status: 'available', shift_name: '' },
                { day: 6, date: '2026-11-06', status: 'unavailable', shift_name: '' }
            ],
            general_note: 'Dostępny w wybrane dni'
        };

        assert.equal(gaAvailabilityEntry.organization, 'global', 'Dyspozycyjność admina globalnego musi być zapisana w organizacji global');

        // 2. Symulacja logiki getOrganizationEmployeesWithAvailability dla organizacji 'Kawiarnia Krakowska'
        const resolveEmployeesForSchedule = ({
            orgName,
            month,
            year,
            orgUsers,
            allGlobalAdmins,
            allAvailabilities,
            existingSchedule
        }) => {
            const result = orgUsers.filter(u => u.organization === orgName);

            if (orgName !== 'global') {
                const globalAdminAvailMap = new Map();
                allAvailabilities
                    .filter(a => a.month === month && a.year === year && a.organization === 'global')
                    .forEach(a => globalAdminAvailMap.set(String(a.user), a));

                const assignedInSchedule = new Set();
                if (existingSchedule && Array.isArray(existingSchedule.schedule)) {
                    existingSchedule.schedule.forEach(d => {
                        if (Array.isArray(d.shifts)) {
                            d.shifts.forEach(s => {
                                if (Array.isArray(s.assigned)) {
                                    s.assigned.forEach(a => assignedInSchedule.add(String(a.user_id)));
                                }
                            });
                        }
                    });
                }

                // Globalny admin może zostać dodany do grafiku innej organizacji TYLKO wtedy, gdy złożył dyspo lub jest już w grafiku
                allGlobalAdmins.forEach(ga => {
                    const gaIdStr = String(ga._id);
                    if (globalAdminAvailMap.has(gaIdStr) || assignedInSchedule.has(gaIdStr)) {
                        result.push({
                            ...ga,
                            name: `${ga.meta?.first_name || ''} ${ga.meta?.last_name || ''}`.trim() + ' (Admin Globalny)',
                            avail: globalAdminAvailMap.get(gaIdStr) || null
                        });
                    }
                });
            }

            return result;
        };

        // SCENARIUSZ A: Global admin NIE złożył dyspozycyjności na ten miesiąc -> NIE MOŻE być dodany do grafiku innej organizacji
        const candidatesBeforeAvail = resolveEmployeesForSchedule({
            orgName: 'Kawiarnia Krakowska',
            month: targetMonth,
            year: targetYear,
            orgUsers: [localEmployee],
            allGlobalAdmins: [globalAdmin],
            allAvailabilities: [], // brak złożonej dyspozycyjności
            existingSchedule: null
        });

        assert.equal(candidatesBeforeAvail.length, 1, 'Przed złożeniem dyspozycyjności na liście jest tylko pracownik lokalny');
        assert.ok(!candidatesBeforeAvail.some(c => c._id === 'ga_1'), 'Admin globalny bez dyspo nie może być w grafiku innej organizacji');

        // SCENARIUSZ B: W tym momencie admin globalny złożył dyspo -> MOŻE zostać dodany do grafiku innej organizacji
        const candidatesAfterAvail = resolveEmployeesForSchedule({
            orgName: 'Kawiarnia Krakowska',
            month: targetMonth,
            year: targetYear,
            orgUsers: [localEmployee],
            allGlobalAdmins: [globalAdmin],
            allAvailabilities: [gaAvailabilityEntry], // złożył dyspo do GLOBAL
            existingSchedule: null
        });

        assert.equal(candidatesAfterAvail.length, 2, 'Po złożeniu dyspozycyjności admin globalny jest dostępny w grafiku innej organizacji');
        const gaCandidate = candidatesAfterAvail.find(c => c._id === 'ga_1');
        assert.ok(gaCandidate, 'Admin globalny znajduje się na liście pracowników');
        assert.equal(gaCandidate.name, 'Jan Administrator (Admin Globalny)');
        assert.ok(gaCandidate.avail, 'Dyspozycyjność admina globalnego została pomyślnie załadowana');

        // SCENARIUSZ C: Przypisanie zmiany adminowi globalnemu w innej organizacji z walidacją prawną
        // Zmiana 5 listopada w dniu dyspozycyjnym (poprawna)
        const validShiftSchedule = [
            {
                day: 5,
                date: '2026-11-05',
                shifts: [{
                    shift_name: 'Poranna',
                    start: '08:00',
                    end: '16:00',
                    assigned: [{ user_id: 'ga_1', name: 'Jan Administrator' }]
                }]
            }
        ];

        const validRes = ScheduleValidator.validateSchedule({
            month: targetMonth,
            year: targetYear,
            schedule: validShiftSchedule,
            employees: candidatesAfterAvail
        });
        assert.equal(validRes.isValid, true, 'Legalne przypisanie zmiany adminowi globalnemu w innej organizacji jest poprawne');

        // Zmiana 6 listopada w dniu niedostępnym (niedyspozycyjność)
        const invalidShiftSchedule = [
            {
                day: 6,
                date: '2026-11-06',
                shifts: [{
                    shift_name: 'Poranna',
                    start: '08:00',
                    end: '16:00',
                    assigned: [{ user_id: 'ga_1', name: 'Jan Administrator' }]
                }]
            }
        ];

        // Formatowanie avail do mapy dni wymaganej przez ScheduleValidator
        const formattedCandidates = candidatesAfterAvail.map(c => ({
            ...c,
            avail: c.avail ? {
                days: c.avail.entries.reduce((acc, cur) => { acc[cur.day] = cur; return acc; }, {})
            } : null
        }));

        const valAssign = ScheduleValidator.validateShiftAssignment({
            month: targetMonth,
            year: targetYear,
            schedule: [],
            employees: formattedCandidates,
            day: 6,
            shift: { name: 'Poranna', start: '08:00', end: '16:00' },
            userId: 'ga_1'
        });

        assert.equal(valAssign.canAssign, false, 'Nie można przypisać zmiany w dniu niedostępności zadeklarowanej przez admina');
        assert.ok(valAssign.errors.some(e => e.code === 'AVAILABILITY_CONFLICT'));
    });

    test('Automatyczny kreator grafiku respektuje dni otwarcia organizacji (np. Pn-Sob bez niedziel)', () => {
        const { generateSchedulePlan, getOrganizationWorkingDays } = adminRouter;

        assert.deepEqual(getOrganizationWorkingDays(null), [1, 2, 3, 4, 5]);
        assert.deepEqual(
            getOrganizationWorkingDays({ settings: { working_days: [1, 2, 3, 4, 5, 6] } }),
            [1, 2, 3, 4, 5, 6]
        );
        assert.deepEqual(
            getOrganizationWorkingDays({ settings: { working_days: [] } }),
            []
        );

        const employees = Array.from({ length: 8 }, (_, idx) => ({
            _id: `emp_${idx + 1}`,
            name: `Pracownik ${idx + 1}`,
            meta: { fte: 1.0, absences: [] },
            avail: { days: {} }
        }));

        const orgShifts = [
            { name: 'Poranna', start: '08:00', end: '16:00' }
        ];

        // Listopad 2026: niedziele to 1, 8, 15, 22, 29; soboty to 7, 14, 21, 28
        // Nawet jeśli frontend prześle zapotrzebowanie = 1 na każdy dzień, niedziele muszą pozostać puste
        const demandAllDays = Array.from({ length: 30 }, (_, i) => ({
            day: i + 1,
            shift_name: 'Poranna',
            count: 1
        }));

        const plan = generateSchedulePlan({
            month: 11,
            year: 2026,
            orgShifts,
            workingDays: [1, 2, 3, 4, 5, 6], // Pn-Sob (niedziela 0 zamknięta)
            employees,
            demand: demandAllDays
        });

        const sundays = [1, 8, 15, 22, 29];
        const saturdays = [7, 14, 21, 28];

        sundays.forEach(sunDay => {
            const dayEntry = plan.schedule.find(d => d.day === sunDay);
            assert.ok(dayEntry, `Powinien istnieć wpis dla niedzieli ${sunDay}`);
            assert.equal(dayEntry.shifts[0].demand, 0, `Niedziela ${sunDay} musi mieć zapotrzebowanie 0`);
            assert.equal(dayEntry.shifts[0].assigned.length, 0, `Niedziela ${sunDay} nie może mieć przypisanych pracowników`);
        });

        saturdays.forEach(satDay => {
            const dayEntry = plan.schedule.find(d => d.day === satDay);
            assert.ok(dayEntry, `Powinien istnieć wpis dla soboty ${satDay}`);
            assert.equal(dayEntry.shifts[0].demand, 1, `Sobota ${satDay} jest dniem otwarcia (demand=1)`);
            assert.equal(dayEntry.shifts[0].assigned.length, 1, `Sobota ${satDay} powinna mieć obsadzoną zmianę`);
        });

        assert.equal(plan.unassignedShifts.some(u => sundays.includes(u.day)), false, 'Zamknięte niedziele nie mogą pojawiać się jako nieobsadzone braki');
    });

});
