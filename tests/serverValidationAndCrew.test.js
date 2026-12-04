const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const ScheduleValidator = require('../validators/ScheduleValidator');
const plannerRouter = require('../routers/planner');

describe('Weryfikacja walidatora i planera po stronie serwera', () => {

    test('Serwerowa walidacja blokuje niepoprawny grafik (naruszenie odpoczynku dobowego)', () => {
        const emp = {
            _id: 'emp_123',
            name: 'Anna Nowak',
            meta: { fte: 1.0, absences: [] },
            avail: { days: {} }
        };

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

        const validation = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule: invalidSchedule,
            employees: [emp]
        });

        assert.equal(validation.isValid, false, 'Walidator serwerowy musi oznaczyć grafik jako niepoprawny');
        assert.equal(validation.hasErrors, true, 'Walidator serwerowy musi zgłosić błędy');
        assert.ok(validation.errors.some(e => e.code === 'DAILY_REST_VIOLATION'), 'Wymagane wykrycie naruszenia odpoczynku dobowego');
    });

    test('Automatyczny kreator grafiku w planner.js respektuje dni otwarcia organizacji (np. Pn-Sob bez niedziel)', () => {
        const { generateSchedulePlan, getOrganizationWorkingDays } = plannerRouter;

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

        const demandAllDays = Array.from({ length: 30 }, (_, i) => ({
            day: i + 1,
            shift_name: 'Poranna',
            count: 1
        }));

        const plan = generateSchedulePlan({
            month: 11,
            year: 2026,
            orgShifts,
            workingDays: [1, 2, 3, 4, 5, 6],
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
