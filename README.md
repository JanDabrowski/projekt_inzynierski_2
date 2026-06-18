# 🗓️ Dyspoflex

**System zarządzania dyspozycyjnością i grafikami pracowników**

Dyspoflex to aplikacja webowa stworzona jako projekt inżynierski, służąca do zarządzania pracownikami, ich dyspozycyjnością oraz grafikami zmian w organizacjach. Aplikacja oferuje panel administracyjny z wielopoziomowym systemem uprawnień oraz mechanizmami aktywacji kont i resetowania haseł.

---

## 📋 Spis treści

- [Technologie](#-technologie)
- [Architektura](#-architektura)
- [Wymagania](#-wymagania)
- [Instalacja i uruchomienie](#-instalacja-i-uruchomienie)
- [Zmienne środowiskowe](#-zmienne-środowiskowe)
- [Struktura projektu](#-struktura-projektu)
- [Funkcjonalności](#-funkcjonalności)
- [Endpointy API](#-endpointy-api)
- [Modele danych](#-modele-danych)
- [Autor](#-autor)

---

## 🛠️ Technologie

| Technologia | Wersja | Zastosowanie |
|---|---|---|
| **Node.js** | 20 (Alpine) | Środowisko uruchomieniowe |
| **Express.js** | - | Framework webowy |
| **MongoDB** | latest | Baza danych NoSQL |
| **Mongoose** | 9.x | ODM dla MongoDB |
| **Handlebars (hbs)** | 4.x | Silnik szablonów |
| **JWT** | 9.x | Autoryzacja tokenowa |
| **bcrypt** | 6.x | Hashowanie haseł |
| **Resend** | 6.x | Wysyłanie e-maili |
| **Docker** | - | Konteneryzacja |

---

## 🏗️ Architektura

```
┌─────────────┐     ┌──────────────┐     ┌───────────┐
│   Klient    │────▶│  Express.js  │────▶│  MongoDB  │
│  (Przegl.)  │◀────│  Port 443    │◀────│ Port 27017│
└─────────────┘     └──────────────┘     └───────────┘
                           │
                    ┌──────┴──────┐
                    │  Middleware  │
                    ├─────────────┤
                    │ JWT Auth    │
                    │ Email       │
                    └─────────────┘
```

Aplikacja korzysta z wzorca **MVC** (Model-View-Controller):
- **Model** — schemat Mongoose (`db.js`)
- **View** — szablony Handlebars (`views/`)
- **Controller** — routery Express (`routers/`)

---

## 📌 Wymagania

- [Docker](https://www.docker.com/) i Docker Compose
- lub Node.js 20+ i MongoDB 6+

---

## 🚀 Instalacja i uruchomienie

### Docker (zalecane)

```bash
# Klonowanie repozytorium
git clone https://github.com/JanDabrowski/projekt_inzynierski_2.git
cd projekt_inzynierski_2

# Budowanie i uruchamianie kontenerów
docker compose up -d --build
```

Aplikacja będzie dostępna pod adresem: **https://localhost:443**

### Ręczne uruchomienie

```bash
# Instalacja zależności
npm install

# Uruchomienie (wymaga działającego MongoDB)
npm start
```

### Konto administratora (dev)

W trybie `NODE_ENV=development` automatycznie tworzone jest konto admina:

| Pole | Wartość |
|---|---|
| Login | `admin` |
| Hasło | `admin` |
| Organizacja | `global` |

---

## 🔐 Zmienne środowiskowe

| Zmienna | Opis | Domyślna wartość |
|---|---|---|
| `DB_HOST` | Host bazy MongoDB | `localhost` |
| `DB_PORT` | Port bazy MongoDB | `27017` |
| `DB_NAME` | Nazwa bazy danych | `dyspoflex_db` |
| `APP_PORT` | Port aplikacji | `443` |
| `ACCESS_TOKEN_SECRET` | Klucz JWT | `secret` |
| `NODE_ENV` | Środowisko | `development` |
| `RESEND_API_KEY` | Klucz API Resend | - |

---

## 📂 Struktura projektu

```
dyspoflex/
├── index.js                    # Punkt wejścia aplikacji
├── config.js                   # Konfiguracja (env vars)
├── db.js                       # Połączenie z MongoDB i modele
├── Dockerfile                  # Obraz Docker (Node 20 Alpine)
├── docker-compose.yml          # Orchestracja kontenerów
│
├── middleware/
│   ├── jwt.js                  # Autoryzacja JWT + odświeżanie tokenów
│   └── email.js                # Wysyłanie e-maili (Resend API)
│
├── routers/
│   ├── user.js                 # Logowanie, rejestracja, hasła
│   ├── admin.js                # Panel administracyjny
│   └── planner.js              # Planowanie grafików
│
├── views/
│   ├── partials/
│   │   ├── head.hbs            # Meta tagi, style
│   │   ├── header.hbs          # Nawigacja + menu boczne
│   │   └── footer.hbs          # Stopka
│   ├── login.hbs               # Strona logowania
│   ├── reg.hbs                 # Formularz rejestracji pracownika
│   ├── admin.hbs               # Panel administracyjny (dashboard)
│   ├── admin-crew-settings.hbs # Zarządzanie załogą
│   ├── admin-org-settings.hbs  # Zarządzanie organizacjami
│   ├── admin-shifts-settings.hbs # Zarządzanie grafikami
│   ├── forgot-password.hbs     # Odzyskiwanie hasła
│   ├── reset-password.hbs      # Resetowanie hasła
│   ├── set-password.hbs        # Ustawianie hasła (aktywacja)
│   ├── myavailability.hbs      # Dyspozycyjność pracownika
│   ├── myshifts.hbs            # Moje zmiany
│   ├── index.hbs               # Strona główna
│   └── 404.hbs                 # Strona błędu 404
│
├── public/
│   ├── styles/
│   │   ├── style.css           # Globalne style + czcionki
│   │   ├── partial_header.css  # Header + menu boczne
│   │   ├── partial_footer.css  # Footer
│   │   ├── login.css           # Strona logowania
│   │   ├── reg.css             # Formularz rejestracji
│   │   ├── admin.css           # Dashboard admina
│   │   ├── admin-crew.css      # Tabela załogi
│   │   └── 404.css             # Strona 404
│   └── images/
│       ├── dyspoflex-ico.svg   # Ikona aplikacji
│       ├── logo.webp           # Logo
│       ├── users-button.jpg    # Tło karty "Użytkownicy"
│       ├── organization-button.jpg # Tło karty "Organizacja"
│       └── shifts-button.jpg   # Tło karty "Grafiki"
│
└── ssl/                        # Certyfikaty SSL
```

---

## ✨ Funkcjonalności

### 👤 Użytkownik
- Logowanie / wylogowanie z tokenem JWT (cookie `httpOnly`, 8h)
- Aktywacja konta przez link e-mail z kodem weryfikacyjnym
- Odzyskiwanie i resetowanie hasła (token 1h)
- Przeglądanie swoich zmian i dyspozycyjności

### 🔧 Administrator
- Panel administracyjny z kartami nawigacyjnymi
- Zarządzanie pracownikami (CRUD) — tabela z wyszukiwarką
- Zarządzanie grafikami zmian
- Rejestracja nowych pracowników z automatycznym e-mailem aktywacyjnym

### 🌐 Superadmin (organizacja `global`)
- Przeglądanie pracowników ze **wszystkich** organizacji
- Zarządzanie organizacjami (dodawanie, edycja, usuwanie)

### 🔒 Bezpieczeństwo
- Hasła hashowane przez **bcrypt** (salt rounds: 10)
- Tokeny JWT z automatycznym odświeżaniem przy każdym żądaniu
- Cookie `httpOnly` + `secure` + `sameSite: lax`
- Ochrona przed enumeracją e-maili przy odzyskiwaniu hasła
- Walidacja duplikatów e-maili przy rejestracji

---

## 🌐 Endpointy API

### Publiczne (bez autoryzacji)

| Metoda | Ścieżka | Opis |
|---|---|---|
| `GET` | `/login` | Strona logowania |
| `POST` | `/login` | Logowanie użytkownika |
| `GET` | `/forgot-password` | Formularz odzyskiwania hasła |
| `POST` | `/forgot-password` | Wysyłanie maila z resetem |
| `GET` | `/set-password?token=...` | Ustawianie hasła (aktywacja) |
| `POST` | `/set-password?token=...` | Zapis nowego hasła |
| `GET` | `/reset-password?token=...` | Formularz resetu hasła |
| `POST` | `/reset-password?token=...` | Zapis zresetowanego hasła |

### Chronione (wymagają JWT)

| Metoda | Ścieżka | Uprawnienia | Opis |
|---|---|---|---|
| `GET` | `/` | Użytkownik | Strona główna |
| `GET` | `/logout` | Użytkownik | Wylogowanie |
| `GET` | `/reg` | Admin | Formularz rejestracji pracownika |
| `POST` | `/reg` | Admin | Rejestracja pracownika |
| `GET` | `/admin` | Admin | Panel administracyjny |
| `GET` | `/admin/crew` | Admin | Lista pracowników |
| `GET` | `/admin/crew/delete/:id` | Admin | Usunięcie pracownika |
| `GET` | `/admin/organizations` | Superadmin | Lista organizacji |

---

## 🗄️ Modele danych

### User

```javascript
{
  username: String,           // Login (email)
  email: String,              // Adres e-mail
  hash_password: String,      // Zahashowane hasło (bcrypt)
  role: String,               // 'user' | 'admin'
  organization: String,       // Nazwa organizacji | 'global'
  ver_code: String,           // Kod weryfikacyjny (JWT)
  is_verified: Boolean,       // Czy konto aktywowane
  reset_token: String,        // Token resetu hasła
  created_at: Date,
  updated_at: Date,
  meta: {
    first_name: String,
    last_name: String,
    phone: String,
    address: String,
    city: String,
    state: String,
    zip: String,
    country: String,
    agreement_start_date: Date,
    agreement_end_date: Date,
    agreement_status: String,
    agreement_type: String,
    agreement_file: String
  }
}
```

### Organization

```javascript
{
  name: String,               // Nazwa organizacji
  address: String,
  city: String,
  state: String,
  zip: String,
  country: String,
  tax_id: String,             // NIP
  phone: String,
  email: String,
  logo: String,
  created_at: Date,
  updated_at: Date,
  settings: {
    availability_to_days: Number,
    shifts: Array
  }
}
```

### WorkSchedule

```javascript
{
  organization: String,
  month: Number,
  year: Number,
  created_by: String,
  created_at: Date,
  updated_by: String,
  updated_at: Date,
  schedule: Array
}
```

---

## 👨‍💻 Autor

**Jan Dąbrowski**

Projekt inżynierski — Dyspoflex v1.0.0

---

## 📄 Licencja

ISC
