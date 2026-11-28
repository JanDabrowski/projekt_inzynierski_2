const bcrypt = require('bcrypt');
const db = require('./db');

const SALT_ROUNDS = 10;
const DEFAULT_ADMIN_PASSWORD = 'Admin1234!';
const DEFAULT_USER_PASSWORD = 'User1234!';

const ORGANIZATIONS_DATA = [
    {
        name: 'NovaTech Sp. z o.o.',
        short_name: 'NOVATECH',
        slug: 'novatech',
        address: 'ul. Prosta 51',
        city: 'Warszawa',
        state: 'Mazowieckie',
        zip: '00-838',
        country: 'Polska',
        tax_id: '5251001122',
        settings: {
            availability_to_days: 15,
            open_hours: { start: '06:00', end: '22:00' },
            working_days: [1, 2, 3, 4, 5],
            shifts: [
                { name: 'Poranna', start: '06:00', end: '14:00' },
                { name: 'Popołudniowa', start: '14:00', end: '22:00' }
            ]
        }
    },
    {
        name: 'BalticLog Logistics S.A.',
        short_name: 'BALTICLOG',
        slug: 'balticlog',
        address: 'ul. Portowa 18',
        city: 'Gdańsk',
        state: 'Pomorskie',
        zip: '80-542',
        country: 'Polska',
        tax_id: '5832002233',
        settings: {
            availability_to_days: 15,
            open_hours: { start: '00:00', end: '23:59' },
            working_days: [1, 2, 3, 4, 5, 6],
            shifts: [
                { name: 'Poranna', start: '06:00', end: '14:00' },
                { name: 'Popołudniowa', start: '14:00', end: '22:00' },
                { name: 'Nocna', start: '22:00', end: '06:00' }
            ]
        }
    },
    {
        name: 'KrakMed Centrum Medyczne',
        short_name: 'KRAKMED',
        slug: 'krakmed',
        address: 'ul. Lubicz 24',
        city: 'Kraków',
        state: 'Małopolskie',
        zip: '31-504',
        country: 'Polska',
        tax_id: '6763003344',
        settings: {
            availability_to_days: 18,
            open_hours: { start: '07:00', end: '21:00' },
            working_days: [1, 2, 3, 4, 5, 6],
            shifts: [
                { name: 'Poranna', start: '07:00', end: '14:00' },
                { name: 'Popołudniowa', start: '14:00', end: '21:00' }
            ]
        }
    },
    {
        name: 'SilesiaProd Fabryka Sp. z o.o.',
        short_name: 'SILESIA',
        slug: 'silesiaprod',
        address: 'ul. Chorzowska 108',
        city: 'Katowice',
        state: 'Śląskie',
        zip: '40-101',
        country: 'Polska',
        tax_id: '6344004455',
        settings: {
            availability_to_days: 14,
            open_hours: { start: '06:00', end: '22:00' },
            working_days: [1, 2, 3, 4, 5],
            shifts: [
                { name: 'Zmiana I', start: '06:00', end: '14:00' },
                { name: 'Zmiana II', start: '14:00', end: '22:00' }
            ]
        }
    },
    {
        name: 'WroRetail Sieć Handlowa',
        short_name: 'WRORETAIL',
        slug: 'wroretail',
        address: 'ul. Powstańców Śląskich 95',
        city: 'Wrocław',
        state: 'Dolnośląskie',
        zip: '53-332',
        country: 'Polska',
        tax_id: '8995005566',
        settings: {
            availability_to_days: 15,
            open_hours: { start: '08:00', end: '21:00' },
            working_days: [1, 2, 3, 4, 5, 6],
            shifts: [
                { name: 'Poranna', start: '08:00', end: '15:00' },
                { name: 'Popołudniowa', start: '14:00', end: '21:00' }
            ]
        }
    },
    {
        name: 'Poznań Gastro Group',
        short_name: 'GASTRO',
        slug: 'gastro',
        address: 'ul. Półwiejska 32',
        city: 'Poznań',
        state: 'Wielkopolskie',
        zip: '61-888',
        country: 'Polska',
        tax_id: '7786006677',
        settings: {
            availability_to_days: 16,
            open_hours: { start: '09:00', end: '23:00' },
            working_days: [0, 1, 2, 3, 4, 5, 6],
            shifts: [
                { name: 'Poranna', start: '09:00', end: '16:00' },
                { name: 'Wieczorna', start: '16:00', end: '23:00' }
            ]
        }
    },
    {
        name: 'Łódź Textile Studio',
        short_name: 'TEXTILE',
        slug: 'textile',
        address: 'ul. Piotrkowska 142',
        city: 'Łódź',
        state: 'Łódzkie',
        zip: '90-062',
        country: 'Polska',
        tax_id: '7257007788',
        settings: {
            availability_to_days: 15,
            open_hours: { start: '07:00', end: '19:00' },
            working_days: [1, 2, 3, 4, 5],
            shifts: [
                { name: 'Poranna', start: '07:00', end: '15:00' },
                { name: 'Popołudniowa', start: '11:00', end: '19:00' }
            ]
        }
    },
    {
        name: 'Szczecin Port Services',
        short_name: 'PORT',
        slug: 'port',
        address: 'ul. Bytomska 7',
        city: 'Szczecin',
        state: 'Zachodniopomorskie',
        zip: '70-603',
        country: 'Polska',
        tax_id: '8518008899',
        settings: {
            availability_to_days: 14,
            open_hours: { start: '00:00', end: '23:59' },
            working_days: [0, 1, 2, 3, 4, 5, 6],
            shifts: [
                { name: 'Poranna', start: '06:00', end: '14:00' },
                { name: 'Popołudniowa', start: '14:00', end: '22:00' },
                { name: 'Nocna', start: '22:00', end: '06:00' }
            ]
        }
    },
    {
        name: 'Lublin Agro-Market Sp. z o.o.',
        short_name: 'AGRO',
        slug: 'agro',
        address: 'ul. Kraśnicka 78',
        city: 'Lublin',
        state: 'Lubelskie',
        zip: '20-718',
        country: 'Polska',
        tax_id: '7129009900',
        settings: {
            availability_to_days: 15,
            open_hours: { start: '06:00', end: '20:00' },
            working_days: [1, 2, 3, 4, 5, 6],
            shifts: [
                { name: 'Poranna', start: '06:00', end: '14:00' },
                { name: 'Popołudniowa', start: '12:00', end: '20:00' }
            ]
        }
    },
    {
        name: 'Białystok EcoEnergy S.A.',
        short_name: 'ECOENERGY',
        slug: 'ecoenergy',
        address: 'ul. Lipowa 41',
        city: 'Białystok',
        state: 'Podlaskie',
        zip: '15-424',
        country: 'Polska',
        tax_id: '5420001011',
        settings: {
            availability_to_days: 15,
            open_hours: { start: '07:00', end: '19:00' },
            working_days: [1, 2, 3, 4, 5],
            shifts: [
                { name: 'Poranna', start: '07:00', end: '15:00' },
                { name: 'Popołudniowa', start: '11:00', end: '19:00' }
            ]
        }
    }
];

const FIRST_NAMES_M = [
    'Adam', 'Bartosz', 'Cezary', 'Damian', 'Filip', 'Grzegorz', 'Hubert',
    'Igor', 'Jakub', 'Kamil', 'Łukasz', 'Maciej', 'Michał', 'Norbert',
    'Oskar', 'Patryk', 'Piotr', 'Rafał', 'Sebastian', 'Szymon', 'Tomasz', 'Wojciech'
];

const FIRST_NAMES_F = [
    'Agnieszka', 'Aleksandra', 'Anna', 'Barbara', 'Dominika', 'Ewa', 'Gabriela',
    'Hanna', 'Izabela', 'Joanna', 'Julia', 'Justyna', 'Karolina', 'Katarzyna',
    'Kinga', 'Magdalena', 'Małgorzata', 'Marta', 'Monika', 'Natalia', 'Paulina', 'Zuzanna'
];

const LAST_NAMES_COMMON = [
    'Nowak', 'Kowalski', 'Wiśniewski', 'Wójcik', 'Kowalczyk', 'Kamiński', 'Lewandowski',
    'Zieliński', 'Szymański', 'Woźniak', 'Dąbrowski', 'Kozłowski', 'Jankowski', 'Mazur',
    'Kwiatkowski', 'Krawczyk', 'Piotrowski', 'Grabowski', 'Nowakowski', 'Pawłowski',
    'Michalski', 'Adamczyk', 'Dudek', 'Zając', 'Wieczorek', 'Jabłoński', 'Król', 'Majewski',
    'Olszewski', 'Jaworski', 'Wróbel', 'Malinowski', 'Pawlak', 'Witkowski', 'Walczak', 'Stępień'
];

const STREETS = [
    'ul. Słoneczna', 'ul. Kwiatowa', 'ul. Polna', 'ul. Leśna', 'ul. Lipowa',
    'ul. Ogrodowa', 'ul. Krótka', 'ul. Szkolna', 'ul. Kolejowa', 'ul. Parkowa',
    'ul. Zielona', 'ul. Spacerowa', 'ul. Mickiewicza', 'ul. Sienkiewicza', 'ul. Kopernika'
];

const FTE_OPTIONS = [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.75, 0.75, 0.5, 0.5];
const AGREEMENT_TYPES = ['Umowa o pracę', 'Umowa o pracę', 'Umowa o pracę', 'Umowa zlecenie', 'B2B'];

function toAsciiSlug(str) {
    const map = {
        'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n',
        'ó': 'o', 'ś': 's', 'ź': 'z', 'ż': 'z',
        'Ą': 'a', 'Ć': 'c', 'Ę': 'e', 'Ł': 'l', 'Ń': 'n',
        'Ó': 'o', 'Ś': 's', 'Ź': 'z', 'Ż': 'z'
    };
    return str
        .split('')
        .map(ch => map[ch] || ch)
        .join('')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
}

function feminizeLastName(lastName) {
    if (lastName.endsWith('ski')) return lastName.slice(0, -1) + 'a';
    if (lastName.endsWith('cki')) return lastName.slice(0, -1) + 'a';
    if (lastName.endsWith('dzki')) return lastName.slice(0, -1) + 'a';
    return lastName;
}

function buildUsersDataset() {
    const users = [];
    const now = new Date();
    const startDate = new Date(now.getFullYear(), 0, 1);
    const endDate = new Date(now.getFullYear() + 2, 11, 31);

    ORGANIZATIONS_DATA.forEach((org, orgIdx) => {
        const domain = `${org.slug}.dyspoflex.test`;

        // 1. Lokalny administrator organizacji (1 na organizację)
        const adminFirstName = FIRST_NAMES_M[(orgIdx * 3) % FIRST_NAMES_M.length];
        const adminLastName = LAST_NAMES_COMMON[(orgIdx * 5) % LAST_NAMES_COMMON.length];
        const adminEmail = `admin@${domain}`;

        users.push({
            username: adminEmail,
            email: adminEmail,
            plainPassword: DEFAULT_ADMIN_PASSWORD,
            role: 'admin',
            organization: org.name,
            is_verified: true,
            ver_code: null,
            reset_token: null,
            created_at: now,
            updated_at: now,
            meta: {
                first_name: adminFirstName,
                last_name: adminLastName,
                phone: `+48 50${orgIdx} ${String(100 + orgIdx * 11).padStart(3, '0')} ${String(200 + orgIdx * 13).padStart(3, '0')}`,
                address: `${STREETS[orgIdx % STREETS.length]} ${10 + orgIdx}`,
                city: org.city,
                state: org.state,
                zip: org.zip,
                country: 'Polska',
                agreement_start_date: startDate,
                agreement_end_date: endDate,
                agreement_status: 'Aktywna',
                agreement_type: 'Umowa o pracę',
                fte: 1.0,
                absences: []
            }
        });

        // 2. 14 pracowników w organizacji (łącznie 15 użytkowników na organizację = 150 kont w systemie)
        const usedEmailsInOrg = new Set([adminEmail]);

        for (let empIdx = 0; empIdx < 14; empIdx++) {
            const isFemale = empIdx % 2 === 0;
            const firstName = isFemale
                ? FIRST_NAMES_F[(orgIdx * 7 + empIdx) % FIRST_NAMES_F.length]
                : FIRST_NAMES_M[(orgIdx * 5 + empIdx) % FIRST_NAMES_M.length];

            const baseLastName = LAST_NAMES_COMMON[(orgIdx * 11 + empIdx * 3) % LAST_NAMES_COMMON.length];
            const lastName = isFemale ? feminizeLastName(baseLastName) : baseLastName;

            let baseLocal = `${toAsciiSlug(firstName)}.${toAsciiSlug(lastName)}`;
            let email = `${baseLocal}@${domain}`;
            let suffix = 2;
            while (usedEmailsInOrg.has(email)) {
                email = `${baseLocal}${suffix}@${domain}`;
                suffix++;
            }
            usedEmailsInOrg.add(email);

            const globalUserIndex = orgIdx * 14 + empIdx + 1;
            const phoneMid = String(100 + ((globalUserIndex * 7) % 900)).padStart(3, '0');
            const phoneEnd = String(100 + ((globalUserIndex * 13) % 900)).padStart(3, '0');

            users.push({
                username: email,
                email: email,
                plainPassword: DEFAULT_USER_PASSWORD,
                role: 'user',
                organization: org.name,
                is_verified: true,
                ver_code: null,
                reset_token: null,
                created_at: now,
                updated_at: now,
                meta: {
                    first_name: firstName,
                    last_name: lastName,
                    phone: `+48 60${orgIdx} ${phoneMid} ${phoneEnd}`,
                    address: `${STREETS[(orgIdx + empIdx) % STREETS.length]} ${empIdx + 1}`,
                    city: org.city,
                    state: org.state,
                    zip: org.zip,
                    country: 'Polska',
                    agreement_start_date: startDate,
                    agreement_end_date: endDate,
                    agreement_status: 'Aktywna',
                    agreement_type: AGREEMENT_TYPES[(orgIdx + empIdx) % AGREEMENT_TYPES.length],
                    fte: FTE_OPTIONS[empIdx],
                    absences: []
                }
            });
        }
    });

    return users;
}

async function seedTestData(options = {}) {
    const quiet = Boolean(options.quiet);
    const now = new Date();

    let orgsCreated = 0;
    for (const orgData of ORGANIZATIONS_DATA) {
        const { slug, ...orgDoc } = orgData;
        const existingOrg = await db.Organization.findOne({ name: orgDoc.name });
        if (!existingOrg) {
            await db.Organization.create({
                ...orgDoc,
                created_at: now,
                updated_at: now
            });
            orgsCreated++;
        }
    }

    const usersDataset = buildUsersDataset();
    const adminPasswordHash = await bcrypt.hash(DEFAULT_ADMIN_PASSWORD, SALT_ROUNDS);
    const userPasswordHash = await bcrypt.hash(DEFAULT_USER_PASSWORD, SALT_ROUNDS);

    const existingUsers = await db.User.find(
        { username: { $in: usersDataset.map(u => u.username) } },
        { username: 1 }
    ).lean();
    const existingSet = new Set(existingUsers.map(u => u.username));

    const toInsert = [];
    for (const u of usersDataset) {
        if (!existingSet.has(u.username)) {
            const { plainPassword, ...userDoc } = u;
            toInsert.push({
                ...userDoc,
                hash_password: u.role === 'admin' ? adminPasswordHash : userPasswordHash
            });
        }
    }

    let usersCreated = 0;
    if (toInsert.length > 0) {
        await db.User.insertMany(toInsert);
        usersCreated = toInsert.length;
    }

    if (!quiet) {
        console.log(`Seed zakończony: dodano ${orgsCreated} organizacji (łącznie ${ORGANIZATIONS_DATA.length}) oraz ${usersCreated} aktywnych użytkowników (łącznie ${usersDataset.length}).`);
    }

    return {
        organizationsTotal: ORGANIZATIONS_DATA.length,
        organizationsCreated: orgsCreated,
        usersTotal: usersDataset.length,
        usersCreated: usersCreated
    };
}

module.exports = {
    ORGANIZATIONS_DATA,
    DEFAULT_ADMIN_PASSWORD,
    DEFAULT_USER_PASSWORD,
    buildUsersDataset,
    seedTestData
};

if (require.main === module) {
    db.connectDB()
        .then(() => seedTestData())
        .then(() => process.exit(0))
        .catch(err => {
            console.error('Błąd podczas seedowania bazy danych:', err);
            process.exit(1);
        });
}
