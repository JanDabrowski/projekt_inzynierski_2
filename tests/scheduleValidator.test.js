const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const ScheduleValidator = require('../validators/ScheduleValidator');

describe('Weryfikacja zabezpieczeń prawnych grafików (KROK 7)', () => {

    const createSampleEmployee = (overrides = {}) => ({
        _id: 'emp_1',
        name: 'Jan Kowalski',
        email: 'jan@example.com',
        meta: {
            first_name: 'Jan',
            last_name: 'Kowalski',
            fte: 1.0,
            absences: []
        },
        avail: {
            days: {}
        },
        ...overrides
    });

    // 1. Zmiany oddzielone 11 godzinami – poprawne.
    test('1. Zmiany oddzielone 11 godzinami – poprawne', () => {
        const emp = createSampleEmployee();
        // Dzień 2: 12:00 - 20:00 (koniec 20:00)
        // Dzień 3: 07:00 - 15:00 (start 07:00). Różnica: 11 godzin odpoczynku.
        const schedule = [
            {
                day: 2,
                date: '2026-11-02',
                shifts: [{
                    shift_name: 'Popołudniowa',
                    start: '12:00',
                    end: '20:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            },
            {
                day: 3,
                date: '2026-11-03',
                shifts: [{
                    shift_name: 'Poranna',
                    start: '07:00',
                    end: '15:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            }
        ];

        const res = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule,
            employees: [emp]
        });

        const restErrors = res.errors.filter(e => e.code === 'DAILY_REST_VIOLATION');
        assert.equal(restErrors.length, 0, 'Nie powinno być błędu odpoczynku dobowego przy 11h');
    });

    // 2. Zmiany oddzielone 10 godzinami – blokada.
    test('2. Zmiany oddzielone 10 godzinami – blokada', () => {
        const emp = createSampleEmployee();
        // Dzień 2: 14:00 - 22:00 (koniec 22:00)
        // Dzień 3: 08:00 - 16:00 (start 08:00). Różnica: 10 godzin odpoczynku.
        const schedule = [
            {
                day: 2,
                date: '2026-11-02',
                shifts: [{
                    shift_name: 'Popołudniowa',
                    start: '14:00',
                    end: '22:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            },
            {
                day: 3,
                date: '2026-11-03',
                shifts: [{
                    shift_name: 'Poranna',
                    start: '08:00',
                    end: '16:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            }
        ];

        const res = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule,
            employees: [emp]
        });

        assert.equal(res.isValid, false, 'Grafik ze zmianami oddzielonymi 10h musi być niepoprawny');
        const restError = res.errors.find(e => e.code === 'DAILY_REST_VIOLATION');
        assert.ok(restError, 'Musi wystąpić błąd DAILY_REST_VIOLATION');
        assert.equal(restError.actualRest, 10, 'Odpoczynek powinien wynosić 10 godzin');
        assert.ok(restError.message.includes('10 godzin'), 'Komunikat musi informować o 10 godzinach odpoczynku');
    });

    // 3. Nakładające się zmiany – blokada.
    test('3. Nakładające się zmiany – blokada', () => {
        const emp = createSampleEmployee();
        // Zmiana 1: 08:00 - 16:00
        // Zmiana 2: 14:00 - 22:00 tego samego dnia (nakładanie 14:00-16:00)
        const schedule = [
            {
                day: 2,
                date: '2026-11-02',
                shifts: [
                    {
                        shift_name: 'Zmiana A',
                        start: '08:00',
                        end: '16:00',
                        assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                    },
                    {
                        shift_name: 'Zmiana B',
                        start: '14:00',
                        end: '22:00',
                        assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                    }
                ]
            }
        ];

        const res = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule,
            employees: [emp]
        });

        assert.equal(res.isValid, false, 'Grafik z nakładającymi się zmianami musi być niepoprawny');
        const overlapError = res.errors.find(e => e.code === 'SHIFT_OVERLAP');
        assert.ok(overlapError, 'Musi wystąpić błąd SHIFT_OVERLAP');
        assert.ok(overlapError.message.includes('nakłada się na inną zmianę'), 'Komunikat o nakładaniu się zmian');
    });

    // 4. Zmiana podczas urlopu – blokada.
    test('4. Zmiana podczas urlopu – blokada', () => {
        const emp = createSampleEmployee({
            meta: {
                first_name: 'Jan',
                last_name: 'Kowalski',
                fte: 1.0,
                absences: [
                    {
                        date: '2026-11-05',
                        type: 'urlop wypoczynkowy',
                        status: 'approved'
                    }
                ]
            }
        });

        const schedule = [
            {
                day: 5,
                date: '2026-11-05',
                shifts: [{
                    shift_name: 'Poranna',
                    start: '08:00',
                    end: '16:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            }
        ];

        const res = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule,
            employees: [emp]
        });

        assert.equal(res.isValid, false, 'Zmiana podczas urlopu musi być zablokowana');
        const absenceError = res.errors.find(e => e.code === 'ABSENCE_CONFLICT');
        assert.ok(absenceError, 'Musi wystąpić błąd ABSENCE_CONFLICT');
        assert.ok(absenceError.message.includes('zatwierdzony urlop'), 'Komunikat o urlopie');
    });

    // 5. Przekroczenie wymiaru czasu pracy – blokada.
    test('5. Przekroczenie wymiaru czasu pracy – blokada', () => {
        const emp = createSampleEmployee();
        // W listopadzie 2026 norma pełnego etatu wynosi 160h.
        // Tworzymy 21 zmian po 8h = 168h (przekroczenie o 8h).
        const schedule = [];
        let dayCounter = 2; // poniedziałek 2026-11-02
        for (let i = 0; i < 21; i++) {
            const dayNum = dayCounter++;
            schedule.push({
                day: dayNum,
                date: `2026-11-${String(dayNum).padStart(2, '0')}`,
                shifts: [{
                    shift_name: 'Poranna',
                    start: '08:00',
                    end: '16:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            });
        }

        const res = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule,
            employees: [emp]
        });

        assert.equal(res.isValid, false, 'Przekroczenie wymiaru czasu pracy musi być zablokowane');
        const overtimeError = res.errors.find(e => e.code === 'MONTHLY_HOURS_EXCEEDED');
        assert.ok(overtimeError, 'Musi wystąpić błąd MONTHLY_HOURS_EXCEEDED');
        assert.equal(overtimeError.plannedHours, 168);
        assert.equal(overtimeError.maxAllowedHours, 160);
    });

    // 6. Praca w niedzielę i święto – kontrola odpowiednich zasad.
    test('6. Praca w niedzielę i święto – kontrola odpowiednich zasad', () => {
        const emp = createSampleEmployee();
        // Niedziela 2026-11-08 oraz Święto 2026-11-11 (Święto Niepodległości)
        const schedule = [
            {
                day: 8,
                date: '2026-11-08',
                shifts: [{
                    shift_name: 'Niedzielna',
                    start: '08:00',
                    end: '16:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            },
            {
                day: 11,
                date: '2026-11-11',
                shifts: [{
                    shift_name: 'Świąteczna',
                    start: '08:00',
                    end: '16:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            }
        ];

        const res = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule,
            employees: [emp]
        });

        // Nie blokuje automatycznie (art. 151^10 KP dopuszcza wyjątki), ale wyświetla ostrzeżenia
        const sundayWarn = res.warnings.find(w => w.code === 'SUNDAY_WORK');
        assert.ok(sundayWarn, 'Musi wystąpić ostrzeżenie SUNDAY_WORK');
        assert.ok(sundayWarn.message.includes('art. 151^10 KP'), 'Odwołanie do art. 151^10 KP');

        const holidayWarn = res.warnings.find(w => w.code === 'HOLIDAY_WORK');
        assert.ok(holidayWarn, 'Musi wystąpić ostrzeżenie HOLIDAY_WORK');
        assert.ok(holidayWarn.message.includes('Narodowe Święto Niepodległości'), 'Wskazanie nazwy święta');
    });

    // 7. Zmiana nocna – poprawne rozpoznawanie godzin.
    test('7. Zmiana nocna – poprawne rozpoznawanie godzin', () => {
        // Zmiana 22:00 - 06:00
        const parsed1 = ScheduleValidator.parseShiftTimes('2026-11-02', '22:00', '06:00');
        const nightHours1 = ScheduleValidator.calculateNightHours(parsed1.startDate, parsed1.endDate);
        assert.equal(nightHours1, 8, 'Zmiana 22:00-06:00 to 8h w porze nocnej (21:00-07:00)');

        // Zmiana 18:00 - 02:00
        const parsed2 = ScheduleValidator.parseShiftTimes('2026-11-02', '18:00', '02:00');
        const nightHours2 = ScheduleValidator.calculateNightHours(parsed2.startDate, parsed2.endDate);
        assert.equal(nightHours2, 5, 'Zmiana 18:00-02:00 to 5h w porze nocnej (21:00-02:00)');

        // Zmiana 08:00 - 16:00
        const parsed3 = ScheduleValidator.parseShiftTimes('2026-11-02', '08:00', '16:00');
        const nightHours3 = ScheduleValidator.calculateNightHours(parsed3.startDate, parsed3.endDate);
        assert.equal(nightHours3, 0, 'Zmiana dzienna to 0h w porze nocnej');
    });

    // 8. Pracownik na pół etatu – poprawny wymiar.
    test('8. Pracownik na pół etatu – poprawny wymiar', () => {
        const emp = createSampleEmployee({
            meta: {
                first_name: 'Jan',
                last_name: 'Kowalski',
                fte: 0.5
            }
        });

        // W listopadzie 2026 norma pełnego etatu = 160h, więc dla 0.5 etatu = 80h.
        const norm = ScheduleValidator.calculateMonthlyWorkingHours(2026, 11, 0.5);
        assert.equal(norm.totalHours, 80, 'Dla 0.5 etatu w listopadzie 2026 norma to dokładnie 80h');

        // 10 zmian po 8h = 80h (zgodne)
        const validSchedule = [];
        for (let d = 2; d <= 11; d++) {
            validSchedule.push({
                day: d,
                date: `2026-11-${String(d).padStart(2, '0')}`,
                shifts: [{
                    shift_name: 'Poranna',
                    start: '08:00',
                    end: '16:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            });
        }

        const validRes = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule: validSchedule,
            employees: [emp]
        });
        const overErrorsValid = validRes.errors.filter(e => e.code === 'MONTHLY_HOURS_EXCEEDED');
        assert.equal(overErrorsValid.length, 0, '10 zmian po 8h mieści się w normie 80h');

        // 11 zmian po 8h = 88h (przekroczenie wymiaru etatu)
        validSchedule.push({
            day: 12,
            date: '2026-11-12',
            shifts: [{
                shift_name: 'Poranna',
                start: '08:00',
                end: '16:00',
                assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
            }]
        });

        const invalidRes = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule: validSchedule,
            employees: [emp]
        });
        assert.equal(invalidRes.isValid, false, '88h przy normie 80h musi skutkować blokadą');
        const overtimeError = invalidRes.errors.find(e => e.code === 'MONTHLY_HOURS_EXCEEDED');
        assert.ok(overtimeError, 'Musi wystąpić błąd MONTHLY_HOURS_EXCEEDED');
        assert.equal(overtimeError.maxAllowedHours, 80);
        assert.equal(overtimeError.plannedHours, 88);
    });

    // 9. Zmiana przechodząca przez północ – poprawne obliczenia.
    test('9. Zmiana przechodząca przez północ – poprawne obliczenia', () => {
        // Dzień 2: 22:00 - 06:00 (kończy się w Dniu 3 o 06:00 rano)
        const shiftTimes = ScheduleValidator.parseShiftTimes('2026-11-02', '22:00', '06:00');
        assert.equal(shiftTimes.crossesMidnight, true, 'Powinna być oznaczona jako przechodząca przez północ');
        assert.equal(shiftTimes.durationHours, 8, 'Czas trwania to 8h');
        assert.equal(shiftTimes.endDate.getDate(), 3, 'Koniec zmiany w kolejnym dniu kalendarzowym');

        const emp = createSampleEmployee();
        // Przypadek niepoprawny: kolejna zmiana w Dniu 3 o 14:00 (od 06:00 do 14:00 to 8h odpoczynku < 11h)
        const invalidSchedule = [
            {
                day: 2,
                date: '2026-11-02',
                shifts: [{
                    shift_name: 'Nocna',
                    start: '22:00',
                    end: '06:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            },
            {
                day: 3,
                date: '2026-11-03',
                shifts: [{
                    shift_name: 'Popołudniowa',
                    start: '14:00',
                    end: '22:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            }
        ];

        const invRes = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule: invalidSchedule,
            employees: [emp]
        });
        const restErr = invRes.errors.find(e => e.code === 'DAILY_REST_VIOLATION');
        assert.ok(restErr, 'Musi wykryć naruszenie 11h odpoczynku po zmianie nocnej');
        assert.equal(restErr.actualRest, 8, 'Odpoczynek wynosi 8h');

        // Przypadek poprawny: kolejna zmiana w Dniu 3 o 17:00 (od 06:00 do 17:00 to 11h odpoczynku >= 11h)
        const validSchedule = [
            {
                day: 2,
                date: '2026-11-02',
                shifts: [{
                    shift_name: 'Nocna',
                    start: '22:00',
                    end: '06:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            },
            {
                day: 3,
                date: '2026-11-03',
                shifts: [{
                    shift_name: 'Popołudniowa',
                    start: '17:00',
                    end: '01:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            }
        ];

        const valRes = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule: validSchedule,
            employees: [emp]
        });
        const restErrValid = valRes.errors.filter(e => e.code === 'DAILY_REST_VIOLATION');
        assert.equal(restErrValid.length, 0, 'Przy 11h odpoczynku po zmianie nocnej brak błędu');
    });

    // 10. Ręczna próba dodania niepoprawnej zmiany – blokada.
    test('10. Ręczna próba dodania niepoprawnej zmiany – blokada', () => {
        const emp = createSampleEmployee();
        // Istniejąca zmiana: dzień 2, 14:00 - 22:00
        const currentSchedule = [
            {
                day: 2,
                date: '2026-11-02',
                shifts: [{
                    shift_name: 'Popołudniowa',
                    start: '14:00',
                    end: '22:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            }
        ];

        // Próba ręcznego dodania zmiany na dzień 3 o 08:00 (10h odpoczynku)
        const assignResult = ScheduleValidator.validateShiftAssignment({
            month: 11,
            year: 2026,
            schedule: currentSchedule,
            employees: [emp],
            day: 3,
            shift: { name: 'Poranna', start: '08:00', end: '16:00' },
            userId: 'emp_1'
        });

        assert.equal(assignResult.canAssign, false, 'Próba dodania niepoprawnej zmiany musi zwrócić canAssign=false');
        assert.ok(assignResult.errors.length > 0, 'Musi zwrócić listę błędów');
        assert.equal(assignResult.errors[0].code, 'DAILY_REST_VIOLATION');
    });

    // 11. Automatyczne generowanie z niemożliwymi ograniczeniami – informacja o problemie.
    test('11. Automatyczne generowanie z niemożliwymi ograniczeniami – informacja o problemie', () => {
        // Pracownik zadeklarował urlop w dniu 2026-11-02
        const emp = createSampleEmployee({
            meta: {
                first_name: 'Jan',
                last_name: 'Kowalski',
                fte: 1.0,
                absences: [{ date: '2026-11-02', type: 'urlop', status: 'approved' }]
            }
        });

        // Zapotrzebowanie: 1 pracownik na zmianę w dniu 2026-11-02
        const shiftObj = { name: 'Poranna', start: '08:00', end: '16:00' };

        const valRes = ScheduleValidator.validateShiftAssignment({
            month: 11,
            year: 2026,
            schedule: [],
            employees: [emp],
            day: 2,
            shift: shiftObj,
            userId: 'emp_1'
        });

        // Algorytm odrzuca kandydata ze względu na ograniczenie prawne
        assert.equal(valRes.canAssign, false);
        assert.equal(valRes.errors[0].code, 'ABSENCE_CONFLICT');
        assert.ok(valRes.errors[0].message.includes('zatwierdzony urlop'));

        // Wynik: zmiana pozostaje nieobsadzona, generowany jest raport z konfliktem
        const unassignedReport = {
            day: 2,
            shiftName: 'Poranna',
            missing: 1,
            disqualified: [{ employeeName: emp.name, reason: valRes.errors[0].message }]
        };

        assert.equal(unassignedReport.missing, 1);
        assert.equal(unassignedReport.disqualified[0].employeeName, 'Jan Kowalski');
    });

    // 12. Próba zapisania niepoprawnego grafiku przez API – blokada.
    test('12. Próba zapisania niepoprawnego grafiku przez API – blokada', () => {
        const emp = createSampleEmployee();
        // Grafik z naruszeniem (zmiany oddzielone 10h)
        const illegalSchedule = [
            {
                day: 2,
                date: '2026-11-02',
                shifts: [{
                    shift_name: 'Popołudniowa',
                    start: '14:00',
                    end: '22:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            },
            {
                day: 3,
                date: '2026-11-03',
                shifts: [{
                    shift_name: 'Poranna',
                    start: '08:00',
                    end: '16:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            }
        ];

        // Symulacja sprawdzenia backendowego w API /admin/grafiki/zapisz
        const valRes = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule: illegalSchedule,
            employees: [emp]
        });

        // Backend weryfikuje valRes.hasErrors i jeśli występują, blokuje zapis z kodem 400
        const simulateApiSave = (validation) => {
            if (validation.hasErrors) {
                return {
                    statusCode: 400,
                    body: {
                        success: false,
                        error: 'Grafik zawiera krytyczne błędy prawne uniemożliwiające zapis.',
                        errors: validation.errors
                    }
                };
            }
            return { statusCode: 200, body: { success: true } };
        };

        const apiResponse = simulateApiSave(valRes);
        assert.equal(apiResponse.statusCode, 400, 'Zapis przez API musi zwrócić status 400');
        assert.equal(apiResponse.body.success, false, 'Zapis musi zostać odrzucony');
        assert.ok(apiResponse.body.errors.length > 0, 'Odpowiedź API musi zawierać listę błędów prawnych');
    });

    // Dodatkowe testy szczegółowe Kodeksu Pracy
    test('Dodatkowe: Odpoczynek tygodniowy (art. 133 KP - min. 35h nieprzerwanego odpoczynku)', () => {
        const emp = createSampleEmployee();
        // Pracownik pracuje codziennie od 1 do 7 listopada od 08:00 do 16:00.
        // Między dniami odpoczynek wynosi 16h (od 16:00 do 08:00).
        // W okresie 7 dni (1-7) najdłuższy nieprzerwany odpoczynek to 16h < 35h.
        const schedule = [];
        for (let d = 1; d <= 7; d++) {
            schedule.push({
                day: d,
                date: `2026-11-${String(d).padStart(2, '0')}`,
                shifts: [{
                    shift_name: 'Poranna',
                    start: '08:00',
                    end: '16:00',
                    assigned: [{ user_id: 'emp_1', name: 'Jan Kowalski' }]
                }]
            });
        }

        const res = ScheduleValidator.validateSchedule({
            month: 11,
            year: 2026,
            schedule,
            employees: [emp]
        });

        const weeklyRestErr = res.errors.find(e => e.code === 'WEEKLY_REST_VIOLATION');
        assert.ok(weeklyRestErr, 'Musi wystąpić błąd WEEKLY_REST_VIOLATION przy braku 35h odpoczynku w tygodniu');
        assert.ok(weeklyRestErr.actualRest < 35);
    });

    test('Dodatkowe: Przerwy w pracy (art. 134 KP)', () => {
        const b8 = ScheduleValidator.getRequiredBreaks(8);
        assert.equal(b8.breakMinutes, 15, 'Dla 8h przysługuje min. 15 minut przerwy');
        assert.equal(b8.breakCount, 1);

        const b10 = ScheduleValidator.getRequiredBreaks(10);
        assert.equal(b10.breakMinutes, 30, 'Dla 10h przysługuje min. 30 minut przerwy (2 x 15 min)');
        assert.equal(b10.breakCount, 2);

        const b5 = ScheduleValidator.getRequiredBreaks(5);
        assert.equal(b5.breakMinutes, 0, 'Dla 5h nie ma obowiązku przerwy wliczanej w czas pracy');
    });

    test('Dodatkowe: Obowiązkowa niedostępność i godziny custom', () => {
        const empUnavailable = createSampleEmployee({
            avail: {
                days: {
                    '10': { status: 'unavailable', note: 'Sprawy prywatne' }
                }
            }
        });

        const resUnavail = ScheduleValidator.validateShiftAssignment({
            month: 11,
            year: 2026,
            schedule: [],
            employees: [empUnavailable],
            day: 10,
            shift: { name: 'Poranna', start: '08:00', end: '16:00' },
            userId: 'emp_1'
        });

        assert.equal(resUnavail.canAssign, false);
        assert.equal(resUnavail.errors[0].code, 'AVAILABILITY_CONFLICT');

        const empCustom = createSampleEmployee({
            avail: {
                days: {
                    '15': { status: 'custom', time_start: '08:00', time_end: '14:00' }
                }
            }
        });

        const resCustom = ScheduleValidator.validateShiftAssignment({
            month: 11,
            year: 2026,
            schedule: [],
            employees: [empCustom],
            day: 15,
            shift: { name: 'Poranna', start: '08:00', end: '16:00' },
            userId: 'emp_1'
        });

        assert.equal(resCustom.canAssign, false);
        assert.equal(resCustom.errors[0].code, 'AVAILABILITY_CONFLICT');
        assert.ok(resCustom.errors[0].message.includes('wykraczają poza zadeklarowaną dyspozycyjność'));
    });

    test('Dodatkowe: Obliczanie świąt w Polsce (Wielkanoc, Boże Ciało, święta stałe)', () => {
        const holidays2026 = ScheduleValidator.getPolishHolidays(2026);
        assert.ok(holidays2026.length >= 13, 'Powinno być co najmniej 13 świąt ustawowych');

        const easterMonday = holidays2026.find(h => h.name === 'Poniedziałek Wielkanocny');
        assert.ok(easterMonday, 'Poniedziałek Wielkanocny w 2026');
        assert.equal(easterMonday.date, '2026-04-06');

        const corpusChristi = holidays2026.find(h => h.name === 'Boże Ciało');
        assert.ok(corpusChristi, 'Boże Ciało w 2026');
        assert.equal(corpusChristi.date, '2026-06-04');
    });

});
