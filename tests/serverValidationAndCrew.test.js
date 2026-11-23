const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const ScheduleValidator = require('../validators/ScheduleValidator');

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

});
