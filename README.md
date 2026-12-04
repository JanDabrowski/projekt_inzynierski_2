#  Dyspoflex

**System zarządzania dyspozycyjnością i grafikami pracowników**

Dyspoflex to aplikacja webowa stworzona jako projekt inżynierski, służąca do zarządzania pracownikami, ich dyspozycyjnością oraz grafikami zmian w organizacjach. Aplikacja oferuje panel administracyjny z wielopoziomowym systemem uprawnień oraz mechanizmami aktywacji kont i resetowania haseł.

---

##  Spis treści

- [Technologie](#-technologie)
- [Architektura](#-architektura)
- [Wymagania](#-wymagania)
- [Instalacja i uruchomienie](#-instalacja-i-uruchomienie)
- [Dane testowe (10 organizacji, 150 aktywnych kont)](#dane-testowe-10-organizacji-150-aktywnych-kont)
- [Zmienne środowiskowe](#-zmienne-środowiskowe)
- [Struktura projektu](#-struktura-projektu)
- [Funkcjonalności](#-funkcjonalności)
- [Endpointy API](#-endpointy-api)
- [Modele danych](#-modele-danych)
- [Autor](#-autor)

---

##  Technologie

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

##  Architektura

```
┌─────────────┐     ┌──────────────┐     ┌───────────┐
│   Klient    │────▶│  Express.js  │────▶│  MongoDB  │
│  (Przegl.)  │◀────│  Port 3000   │◀────│ Port 27017│
└─────────────┘     └──────────────┘     └───────────┘
                           │
              ┌────────────┴────────────┐
              ▼                         ▼
       ┌─────────────┐           ┌──────────────┐
       │  Middleware │           │  Walidator   │
       ├─────────────┤           ├──────────────┤
       │ JWT Auth    │           │ Kodeks Pracy │
       │ Email       │           │ (serwerowy)  │
       └─────────────┘           └──────────────┘
```

Aplikacja korzysta z architektury warstwowej opartej o wzorzec **MVC**:
- **Model** — schematy Mongoose (`db.js`: `User`, `Organization`, `Shifts`, `Availability`)
- **View** — szablony Handlebars (`views/`)
- **Controller** — routery Express (`routers/user.js`, `routers/admin.js`, `routers/planner.js`)
- **Validator** — serwerowy moduł walidacji reguł Kodeksu Pracy i dyspozycyjności (`validators/ScheduleValidator.js`)

---

##  Wymagania

- [Docker](https://www.docker.com/) i Docker Compose
- lub Node.js 20+ i MongoDB 6+

---

##  Instalacja i uruchomienie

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

### Dane testowe (10 organizacji, 150 aktywnych kont)

W trybie `NODE_ENV=development` baza danych bez organizacji jest automatycznie zasilana danymi testowymi przy starcie aplikacji. Można je też wygenerować ręcznie poleceniem:

```bash
npm run seed
```

Wszystkie konta testowe są **aktywne** (`is_verified: true`). Do każdej z 10 organizacji przypisano **15 kont** (1 lokalnego administratora oraz 14 pracowników — łącznie **150 kont**):

- Domyślne hasło lokalnych administratorów: `Admin1234!`
- Domyślne hasło pracowników: `User1234!`

#### Podsumowanie organizacji i administratorów lokalnych

| # | Organizacja | Skrót | Miasto | Login administratora lokalnego | Hasło | Liczba kont |
|---|---|---|---|---|---|---|
| 1 | NovaTech Sp. z o.o. | `NOVATECH` | Warszawa | `admin@novatech.dyspoflex.test` | `Admin1234!` | 15 (1 admin + 14 prac.) |
| 2 | BalticLog Logistics S.A. | `BALTICLOG` | Gdańsk | `admin@balticlog.dyspoflex.test` | `Admin1234!` | 15 (1 admin + 14 prac.) |
| 3 | KrakMed Centrum Medyczne | `KRAKMED` | Kraków | `admin@krakmed.dyspoflex.test` | `Admin1234!` | 15 (1 admin + 14 prac.) |
| 4 | SilesiaProd Fabryka Sp. z o.o. | `SILESIA` | Katowice | `admin@silesiaprod.dyspoflex.test` | `Admin1234!` | 15 (1 admin + 14 prac.) |
| 5 | WroRetail Sieć Handlowa | `WRORETAIL` | Wrocław | `admin@wroretail.dyspoflex.test` | `Admin1234!` | 15 (1 admin + 14 prac.) |
| 6 | Poznań Gastro Group | `GASTRO` | Poznań | `admin@gastro.dyspoflex.test` | `Admin1234!` | 15 (1 admin + 14 prac.) |
| 7 | Łódź Textile Studio | `TEXTILE` | Łódź | `admin@textile.dyspoflex.test` | `Admin1234!` | 15 (1 admin + 14 prac.) |
| 8 | Szczecin Port Services | `PORT` | Szczecin | `admin@port.dyspoflex.test` | `Admin1234!` | 15 (1 admin + 14 prac.) |
| 9 | Lublin Agro-Market Sp. z o.o. | `AGRO` | Lublin | `admin@agro.dyspoflex.test` | `Admin1234!` | 15 (1 admin + 14 prac.) |
| 10 | Białystok EcoEnergy S.A. | `ECOENERGY` | Białystok | `admin@ecoenergy.dyspoflex.test` | `Admin1234!` | 15 (1 admin + 14 prac.) |

#### Pełna lista danych logowania (150 kont)

<details>
<summary><strong>1. NovaTech Sp. z o.o.</strong> (15 kont — 1 administrator lokalny, 14 pracowników)</summary>

| Lp. | Rola | Imię i nazwisko | Login (e-mail) | Hasło | Etat (FTE) | Status |
|---|---|---|---|---|---|---|
| 1 | Admin lokalny | Adam Nowak | `admin@novatech.dyspoflex.test` | `Admin1234!` | 1 | Aktywne |
| 2 | Pracownik | Agnieszka Nowak | `agnieszka.nowak@novatech.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 3 | Pracownik | Bartosz Wójcik | `bartosz.wojcik@novatech.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 4 | Pracownik | Anna Lewandowska | `anna.lewandowska@novatech.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 5 | Pracownik | Damian Woźniak | `damian.wozniak@novatech.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 6 | Pracownik | Dominika Jankowska | `dominika.jankowska@novatech.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 7 | Pracownik | Grzegorz Krawczyk | `grzegorz.krawczyk@novatech.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 8 | Pracownik | Gabriela Nowakowska | `gabriela.nowakowska@novatech.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 9 | Pracownik | Igor Adamczyk | `igor.adamczyk@novatech.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 10 | Pracownik | Izabela Wieczorek | `izabela.wieczorek@novatech.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 11 | Pracownik | Kamil Majewski | `kamil.majewski@novatech.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 12 | Pracownik | Julia Wróbel | `julia.wrobel@novatech.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 13 | Pracownik | Maciej Witkowski | `maciej.witkowski@novatech.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 14 | Pracownik | Karolina Nowak | `karolina.nowak@novatech.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |
| 15 | Pracownik | Norbert Wójcik | `norbert.wojcik@novatech.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |

</details>

<details>
<summary><strong>2. BalticLog Logistics S.A.</strong> (15 kont — 1 administrator lokalny, 14 pracowników)</summary>

| Lp. | Rola | Imię i nazwisko | Login (e-mail) | Hasło | Etat (FTE) | Status |
|---|---|---|---|---|---|---|
| 1 | Admin lokalny | Damian Kamiński | `admin@balticlog.dyspoflex.test` | `Admin1234!` | 1 | Aktywne |
| 2 | Pracownik | Hanna Kozłowska | `hanna.kozlowska@balticlog.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 3 | Pracownik | Hubert Kwiatkowski | `hubert.kwiatkowski@balticlog.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 4 | Pracownik | Joanna Grabowska | `joanna.grabowska@balticlog.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 5 | Pracownik | Jakub Michalski | `jakub.michalski@balticlog.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 6 | Pracownik | Justyna Zając | `justyna.zajac@balticlog.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 7 | Pracownik | Łukasz Król | `lukasz.krol@balticlog.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 8 | Pracownik | Katarzyna Jaworska | `katarzyna.jaworska@balticlog.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 9 | Pracownik | Michał Pawlak | `michal.pawlak@balticlog.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 10 | Pracownik | Magdalena Stępień | `magdalena.stepien@balticlog.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 11 | Pracownik | Oskar Wiśniewski | `oskar.wisniewski@balticlog.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 12 | Pracownik | Marta Kamińska | `marta.kaminska@balticlog.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 13 | Pracownik | Piotr Szymański | `piotr.szymanski@balticlog.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 14 | Pracownik | Natalia Kozłowska | `natalia.kozlowska@balticlog.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |
| 15 | Pracownik | Sebastian Kwiatkowski | `sebastian.kwiatkowski@balticlog.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |

</details>

<details>
<summary><strong>3. KrakMed Centrum Medyczne</strong> (15 kont — 1 administrator lokalny, 14 pracowników)</summary>

| Lp. | Rola | Imię i nazwisko | Login (e-mail) | Hasło | Etat (FTE) | Status |
|---|---|---|---|---|---|---|
| 1 | Admin lokalny | Hubert Dąbrowski | `admin@krakmed.dyspoflex.test` | `Admin1234!` | 1 | Aktywne |
| 2 | Pracownik | Kinga Dudek | `kinga.dudek@krakmed.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 3 | Pracownik | Maciej Jabłoński | `maciej.jablonski@krakmed.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 4 | Pracownik | Małgorzata Olszewska | `malgorzata.olszewska@krakmed.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 5 | Pracownik | Norbert Malinowski | `norbert.malinowski@krakmed.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 6 | Pracownik | Monika Walczak | `monika.walczak@krakmed.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 7 | Pracownik | Patryk Kowalski | `patryk.kowalski@krakmed.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 8 | Pracownik | Paulina Kowalczyk | `paulina.kowalczyk@krakmed.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 9 | Pracownik | Rafał Zieliński | `rafal.zielinski@krakmed.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 10 | Pracownik | Agnieszka Dąbrowska | `agnieszka.dabrowska@krakmed.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 11 | Pracownik | Szymon Mazur | `szymon.mazur@krakmed.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 12 | Pracownik | Anna Piotrowska | `anna.piotrowska@krakmed.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 13 | Pracownik | Wojciech Pawłowski | `wojciech.pawlowski@krakmed.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 14 | Pracownik | Dominika Dudek | `dominika.dudek@krakmed.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |
| 15 | Pracownik | Bartosz Jabłoński | `bartosz.jablonski@krakmed.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |

</details>

<details>
<summary><strong>4. SilesiaProd Fabryka Sp. z o.o.</strong> (15 kont — 1 administrator lokalny, 14 pracowników)</summary>

| Lp. | Rola | Imię i nazwisko | Login (e-mail) | Hasło | Etat (FTE) | Status |
|---|---|---|---|---|---|---|
| 1 | Admin lokalny | Kamil Krawczyk | `admin@silesiaprod.dyspoflex.test` | `Admin1234!` | 1 | Aktywne |
| 2 | Pracownik | Zuzanna Witkowska | `zuzanna.witkowska@silesiaprod.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 3 | Pracownik | Piotr Nowak | `piotr.nowak@silesiaprod.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 4 | Pracownik | Aleksandra Wójcik | `aleksandra.wojcik@silesiaprod.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 5 | Pracownik | Sebastian Lewandowski | `sebastian.lewandowski@silesiaprod.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 6 | Pracownik | Barbara Woźniak | `barbara.wozniak@silesiaprod.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 7 | Pracownik | Tomasz Jankowski | `tomasz.jankowski@silesiaprod.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 8 | Pracownik | Ewa Krawczyk | `ewa.krawczyk@silesiaprod.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 9 | Pracownik | Adam Nowakowski | `adam.nowakowski@silesiaprod.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 10 | Pracownik | Hanna Adamczyk | `hanna.adamczyk@silesiaprod.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 11 | Pracownik | Cezary Wieczorek | `cezary.wieczorek@silesiaprod.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 12 | Pracownik | Joanna Majewska | `joanna.majewska@silesiaprod.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 13 | Pracownik | Filip Wróbel | `filip.wrobel@silesiaprod.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 14 | Pracownik | Justyna Witkowska | `justyna.witkowska@silesiaprod.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |
| 15 | Pracownik | Hubert Nowak | `hubert.nowak@silesiaprod.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |

</details>

<details>
<summary><strong>5. WroRetail Sieć Handlowa</strong> (15 kont — 1 administrator lokalny, 14 pracowników)</summary>

| Lp. | Rola | Imię i nazwisko | Login (e-mail) | Hasło | Etat (FTE) | Status |
|---|---|---|---|---|---|---|
| 1 | Admin lokalny | Michał Michalski | `admin@wroretail.dyspoflex.test` | `Admin1234!` | 1 | Aktywne |
| 2 | Pracownik | Gabriela Szymańska | `gabriela.szymanska@wroretail.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 3 | Pracownik | Wojciech Kozłowski | `wojciech.kozlowski@wroretail.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 4 | Pracownik | Izabela Kwiatkowska | `izabela.kwiatkowska@wroretail.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 5 | Pracownik | Bartosz Grabowski | `bartosz.grabowski@wroretail.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 6 | Pracownik | Julia Michalska | `julia.michalska@wroretail.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 7 | Pracownik | Damian Zając | `damian.zajac@wroretail.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 8 | Pracownik | Karolina Król | `karolina.krol@wroretail.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 9 | Pracownik | Grzegorz Jaworski | `grzegorz.jaworski@wroretail.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 10 | Pracownik | Kinga Pawlak | `kinga.pawlak@wroretail.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 11 | Pracownik | Igor Stępień | `igor.stepien@wroretail.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 12 | Pracownik | Małgorzata Wiśniewska | `malgorzata.wisniewska@wroretail.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 13 | Pracownik | Kamil Kamiński | `kamil.kaminski@wroretail.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 14 | Pracownik | Monika Szymańska | `monika.szymanska@wroretail.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |
| 15 | Pracownik | Maciej Kozłowski | `maciej.kozlowski@wroretail.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |

</details>

<details>
<summary><strong>6. Poznań Gastro Group</strong> (15 kont — 1 administrator lokalny, 14 pracowników)</summary>

| Lp. | Rola | Imię i nazwisko | Login (e-mail) | Hasło | Etat (FTE) | Status |
|---|---|---|---|---|---|---|
| 1 | Admin lokalny | Patryk Jabłoński | `admin@gastro.dyspoflex.test` | `Admin1234!` | 1 | Aktywne |
| 2 | Pracownik | Katarzyna Pawłowska | `katarzyna.pawlowska@gastro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 3 | Pracownik | Filip Dudek | `filip.dudek@gastro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 4 | Pracownik | Magdalena Jabłońska | `magdalena.jablonska@gastro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 5 | Pracownik | Hubert Olszewski | `hubert.olszewski@gastro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 6 | Pracownik | Marta Malinowska | `marta.malinowska@gastro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 7 | Pracownik | Jakub Walczak | `jakub.walczak@gastro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 8 | Pracownik | Natalia Kowalska | `natalia.kowalska@gastro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 9 | Pracownik | Łukasz Kowalczyk | `lukasz.kowalczyk@gastro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 10 | Pracownik | Zuzanna Zielińska | `zuzanna.zielinska@gastro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 11 | Pracownik | Michał Dąbrowski | `michal.dabrowski@gastro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 12 | Pracownik | Aleksandra Mazur | `aleksandra.mazur@gastro.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 13 | Pracownik | Oskar Piotrowski | `oskar.piotrowski@gastro.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 14 | Pracownik | Barbara Pawłowska | `barbara.pawlowska@gastro.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |
| 15 | Pracownik | Piotr Dudek | `piotr.dudek@gastro.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |

</details>

<details>
<summary><strong>7. Łódź Textile Studio</strong> (15 kont — 1 administrator lokalny, 14 pracowników)</summary>

| Lp. | Rola | Imię i nazwisko | Login (e-mail) | Hasło | Etat (FTE) | Status |
|---|---|---|---|---|---|---|
| 1 | Admin lokalny | Sebastian Wróbel | `admin@textile.dyspoflex.test` | `Admin1234!` | 1 | Aktywne |
| 2 | Pracownik | Paulina Wróbel | `paulina.wrobel@textile.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 3 | Pracownik | Kamil Witkowski | `kamil.witkowski@textile.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 4 | Pracownik | Agnieszka Nowak | `agnieszka.nowak@textile.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 5 | Pracownik | Maciej Wójcik | `maciej.wojcik@textile.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 6 | Pracownik | Anna Lewandowska | `anna.lewandowska@textile.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 7 | Pracownik | Norbert Woźniak | `norbert.wozniak@textile.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 8 | Pracownik | Dominika Jankowska | `dominika.jankowska@textile.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 9 | Pracownik | Patryk Krawczyk | `patryk.krawczyk@textile.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 10 | Pracownik | Gabriela Nowakowska | `gabriela.nowakowska@textile.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 11 | Pracownik | Rafał Adamczyk | `rafal.adamczyk@textile.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 12 | Pracownik | Izabela Wieczorek | `izabela.wieczorek@textile.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 13 | Pracownik | Szymon Majewski | `szymon.majewski@textile.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 14 | Pracownik | Julia Wróbel | `julia.wrobel@textile.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |
| 15 | Pracownik | Wojciech Witkowski | `wojciech.witkowski@textile.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |

</details>

<details>
<summary><strong>8. Szczecin Port Services</strong> (15 kont — 1 administrator lokalny, 14 pracowników)</summary>

| Lp. | Rola | Imię i nazwisko | Login (e-mail) | Hasło | Etat (FTE) | Status |
|---|---|---|---|---|---|---|
| 1 | Admin lokalny | Wojciech Stępień | `admin@port.dyspoflex.test` | `Admin1234!` | 1 | Aktywne |
| 2 | Pracownik | Ewa Kamińska | `ewa.kaminska@port.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 3 | Pracownik | Oskar Szymański | `oskar.szymanski@port.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 4 | Pracownik | Hanna Kozłowska | `hanna.kozlowska@port.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 5 | Pracownik | Piotr Kwiatkowski | `piotr.kwiatkowski@port.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 6 | Pracownik | Joanna Grabowska | `joanna.grabowska@port.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 7 | Pracownik | Sebastian Michalski | `sebastian.michalski@port.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 8 | Pracownik | Justyna Zając | `justyna.zajac@port.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 9 | Pracownik | Tomasz Król | `tomasz.krol@port.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 10 | Pracownik | Katarzyna Jaworska | `katarzyna.jaworska@port.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 11 | Pracownik | Adam Pawlak | `adam.pawlak@port.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 12 | Pracownik | Magdalena Stępień | `magdalena.stepien@port.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 13 | Pracownik | Cezary Wiśniewski | `cezary.wisniewski@port.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 14 | Pracownik | Marta Kamińska | `marta.kaminska@port.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |
| 15 | Pracownik | Filip Szymański | `filip.szymanski@port.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |

</details>

<details>
<summary><strong>9. Lublin Agro-Market Sp. z o.o.</strong> (15 kont — 1 administrator lokalny, 14 pracowników)</summary>

| Lp. | Rola | Imię i nazwisko | Login (e-mail) | Hasło | Etat (FTE) | Status |
|---|---|---|---|---|---|---|
| 1 | Admin lokalny | Cezary Kowalczyk | `admin@agro.dyspoflex.test` | `Admin1234!` | 1 | Aktywne |
| 2 | Pracownik | Karolina Piotrowska | `karolina.piotrowska@agro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 3 | Pracownik | Szymon Pawłowski | `szymon.pawlowski@agro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 4 | Pracownik | Kinga Dudek | `kinga.dudek@agro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 5 | Pracownik | Wojciech Jabłoński | `wojciech.jablonski@agro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 6 | Pracownik | Małgorzata Olszewska | `malgorzata.olszewska@agro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 7 | Pracownik | Bartosz Malinowski | `bartosz.malinowski@agro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 8 | Pracownik | Monika Walczak | `monika.walczak@agro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 9 | Pracownik | Damian Kowalski | `damian.kowalski@agro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 10 | Pracownik | Paulina Kowalczyk | `paulina.kowalczyk@agro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 11 | Pracownik | Grzegorz Zieliński | `grzegorz.zielinski@agro.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 12 | Pracownik | Agnieszka Dąbrowska | `agnieszka.dabrowska@agro.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 13 | Pracownik | Igor Mazur | `igor.mazur@agro.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 14 | Pracownik | Anna Piotrowska | `anna.piotrowska@agro.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |
| 15 | Pracownik | Kamil Pawłowski | `kamil.pawlowski@agro.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |

</details>

<details>
<summary><strong>10. Białystok EcoEnergy S.A.</strong> (15 kont — 1 administrator lokalny, 14 pracowników)</summary>

| Lp. | Rola | Imię i nazwisko | Login (e-mail) | Hasło | Etat (FTE) | Status |
|---|---|---|---|---|---|---|
| 1 | Admin lokalny | Grzegorz Woźniak | `admin@ecoenergy.dyspoflex.test` | `Admin1234!` | 1 | Aktywne |
| 2 | Pracownik | Natalia Majewska | `natalia.majewska@ecoenergy.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 3 | Pracownik | Cezary Wróbel | `cezary.wrobel@ecoenergy.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 4 | Pracownik | Zuzanna Witkowska | `zuzanna.witkowska@ecoenergy.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 5 | Pracownik | Filip Nowak | `filip.nowak@ecoenergy.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 6 | Pracownik | Aleksandra Wójcik | `aleksandra.wojcik@ecoenergy.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 7 | Pracownik | Hubert Lewandowski | `hubert.lewandowski@ecoenergy.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 8 | Pracownik | Barbara Woźniak | `barbara.wozniak@ecoenergy.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 9 | Pracownik | Jakub Jankowski | `jakub.jankowski@ecoenergy.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 10 | Pracownik | Ewa Krawczyk | `ewa.krawczyk@ecoenergy.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 11 | Pracownik | Łukasz Nowakowski | `lukasz.nowakowski@ecoenergy.dyspoflex.test` | `User1234!` | 1 | Aktywne |
| 12 | Pracownik | Hanna Adamczyk | `hanna.adamczyk@ecoenergy.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 13 | Pracownik | Michał Wieczorek | `michal.wieczorek@ecoenergy.dyspoflex.test` | `User1234!` | 0.75 | Aktywne |
| 14 | Pracownik | Joanna Majewska | `joanna.majewska@ecoenergy.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |
| 15 | Pracownik | Oskar Wróbel | `oskar.wrobel@ecoenergy.dyspoflex.test` | `User1234!` | 0.5 | Aktywne |

</details>

---

##  Zmienne środowiskowe

| Zmienna | Opis | Domyślna wartość |
|---|---|---|
| `DB_HOST` | Host bazy MongoDB | `localhost` |
| `DB_PORT` | Port bazy MongoDB | `27017` |
| `DB_NAME` | Nazwa bazy danych | `test` (zalecane `dyspoflex_db`) |
| `APP_PORT` | Port aplikacji | `3000` (w prod HTTPS np. `443`) |
| `ACCESS_TOKEN_SECRET` | Klucz podpisu JWT | - |
| `NODE_ENV` | Środowisko (`development` / `production`) | - |
| `RESEND_API_KEY` | Klucz API Resend | - |

---

##  Struktura projektu

```
dyspoflex/
├── index.js                      # Punkt wejścia aplikacji, routing, dashboard
├── config.js                     # Konfiguracja (zmienne środowiskowe)
├── db.js                         # Połączenie z MongoDB i schematy Mongoose
├── seed.js                       # Generator danych testowych (10 organizacji, 150 kont)
├── Dockerfile                    # Obraz Docker (Node 20 Alpine)
├── docker-compose.yml            # Orkiestracja kontenerów (app + mongo)
│
├── middleware/
│   ├── jwt.js                    # Autoryzacja JWT + sliding session (15 min)
│   └── email.js                  # Wysyłanie e-maili (Resend API)
│
├── validators/
│   └── ScheduleValidator.js      # Serwerowa walidacja KP, świąt, norm i dyspozycyjności
│
├── routers/
│   ├── user.js                   # Logowanie, rejestracja, hasła, dyspozycyjność
│   ├── admin.js                  # Panel admina, zarządzanie załogą i organizacjami
│   └── planner.js                # Grafiki, kreator, generator automatyczny, walidacja
│
├── views/
│   ├── partials/
│   │   ├── head.hbs              # Meta tagi, motyw, arkusze stylów
│   │   ├── header.hbs            # Nawigacja + menu boczne
│   │   ├── footer.hbs            # Stopka
│   │   └── calendar.hbs          # Komponent kalendarza
│   ├── login.hbs                 # Strona logowania
│   ├── reg.hbs                   # Formularz rejestracji pracownika
│   ├── reg-org.hbs               # Formularz rejestracji organizacji
│   ├── admin.hbs                 # Panel administracyjny (dashboard)
│   ├── admin-crew-settings.hbs   # Lista i filtrowanie załogi
│   ├── admin-crew-edit.hbs       # Edycja pracownika (etat FTE, nieobecności)
│   ├── admin-org-settings.hbs    # Lista organizacji (superadmin)
│   ├── admin-org-edit.hbs        # Ustawienia organizacji (zmiany, dni robocze)
│   ├── admin-shifts-settings.hbs # Lista grafików i podgląd dyspozycyjności
│   ├── admin-shifts-builder.hbs  # Kreator i edytor grafików
│   ├── forgot-password.hbs       # Odzyskiwanie hasła
│   ├── reset-password.hbs        # Resetowanie hasła
│   ├── set-password.hbs          # Ustawianie hasła (aktywacja)
│   ├── myavailability.hbs        # Deklaracja dyspozycyjności pracownika
│   ├── myshifts.hbs              # Mój grafik (opublikowane zmiany)
│   ├── index.hbs                 # Strona główna
│   └── 404.hbs                   # Strona błędu 404
│
└── public/
    ├── styles/                   # Arkusze CSS z tokenami jasnego i ciemnego motywu
    │   ├── style.css
    │   ├── partial_header.css
    │   ├── partial_footer.css
    │   ├── login.css
    │   ├── reg.css
    │   ├── admin.css
    │   ├── admin-crew.css
    │   ├── admin-crew-edit.css
    │   ├── admin-shifts-builder.css
    │   ├── admin-shifts-settings.css
    │   ├── availability.css
    │   ├── calendar.css
    │   ├── home.css
    │   └── 404.css
    └── images/
        ├── dyspoflex-ico.svg
        ├── logo.webp
        ├── users-button.jpg
        ├── organization-button.jpg
        └── shifts-button.jpg
```

---

##  Funkcjonalności

###  Użytkownik
- Logowanie / wylogowanie z tokenem JWT (cookie `httpOnly`, ważność `15m` z odświeżaniem przy aktywności)
- Aktywacja konta przez link e-mail z kodem weryfikacyjnym (`72h`)
- Odzyskiwanie i resetowanie hasła (token `1h`)
- Deklarowanie miesięcznej dyspozycyjności (`/dyspozycyjnosc`) z poszanowaniem terminu organizacji
- Przeglądanie opublikowanego grafiku (`/moj-grafik`) i nadchodzących zmian na stronie głównej

###  Administrator lokalny
- Panel administracyjny (`/admin`) oraz edycja ustawień swojej organizacji (zmiany, dni robocze `working_days`, termin dyspozycyjności)
- Zarządzanie pracownikami swojej organizacji (rejestracja, edycja etatu FTE i nieobecności, usuwanie)
- Kreator grafików (`/admin/grafiki/kreator`) z ręcznym przypisywaniem i **automatycznym generatorem** respektującym dni otwarcia organizacji, dyspozycyjność i Kodeks Pracy
- Pełna serwerowa walidacja KP (odpoczynek dobowy 11h, tygodniowy 35h, doba pracownicza 24h, limit godzin wg art. 130 KP, urlopy, praca nocna i przez północ) oraz cykl życia grafiku (`draft` / `published`)

###  Superadmin (organizacja `global`)
- Przeglądanie i edycja pracowników ze **wszystkich** organizacji
- Rejestracja i konfiguracja wszystkich organizacji
- Możliwość złożenia własnej dyspozycyjności do organizacji `global` i przypisania do grafików innych organizacji

###  Bezpieczeństwo
- Hasła hashowane przez **bcrypt** (salt rounds: `10`)
- Tokeny JWT (`15m`) z automatycznym odświeżaniem (*sliding session*) przy każdym autoryzowanym żądaniu
- Cookie `httpOnly` + `secure` (na połączeniach HTTPS) + `sameSite: 'lax'`
- Ochrona przed enumeracją e-maili przy odzyskiwaniu hasła
- Izolacja danych pomiędzy organizacjami dla administratorów lokalnych i użytkowników
- Twarda walidacja reguł Kodeksu Pracy po stronie serwera przy zapisie i publikacji grafiku

---

##  Endpointy API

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
| `GET` | `/` | Użytkownik | Strona główna (podsumowanie zmian i dyspozycyjności) |
| `GET` | `/logout` | Użytkownik | Wylogowanie |
| `GET` / `POST` | `/dyspozycyjnosc` | Użytkownik | Formularz i zapis dyspozycyjności na kolejny miesiąc |
| `GET` | `/moj-grafik` | Użytkownik | Opublikowany grafik pracownika |
| `GET` / `POST` | `/reg` | Admin | Formularz i rejestracja pracownika |
| `GET` | `/admin` | Admin | Panel administracyjny |
| `GET` | `/admin/crew` | Admin | Lista pracowników |
| `GET` / `POST` | `/admin/crew/edit/:id` | Admin | Edycja danych, etatu (FTE) i nieobecności pracownika |
| `GET` | `/admin/crew/delete/:id` | Admin | Usunięcie pracownika |
| `GET` | `/admin/organization` | Admin | Przekierowanie do edycji własnej organizacji |
| `GET` / `POST` | `/admin/org/edit/:id` | Admin | Edycja zmian, godzin otwarcia i dni roboczych |
| `GET` | `/admin/organizations` | Superadmin | Lista wszystkich organizacji |
| `GET` / `POST` | `/admin/organizations/register` | Superadmin | Rejestracja nowej organizacji |
| `GET` | `/admin/grafiki` | Admin | Lista grafików i statusów dyspozycyjności załogi |
| `GET` | `/admin/grafiki/kreator` | Admin | Kreator / edytor grafiku |
| `POST` | `/admin/grafiki/kandydaci` | Admin | Lista kandydatów z serwerową walidacją KP dla zmiany |
| `POST` | `/admin/grafiki/waliduj-zmiane` | Admin | Serwerowa walidacja pojedynczego przypisania |
| `POST` | `/admin/grafiki/waliduj` | Admin | Serwerowa walidacja całego grafiku (raport KP) |
| `POST` | `/admin/grafiki/generuj` | Admin | Automatyczne układanie grafiku na serwerze |
| `POST` | `/admin/grafiki/zapisz` | Admin | Zapis wersji roboczej lub publikacja grafiku |
| `GET` | `/admin/grafiki/usun/:id` | Admin | Usunięcie grafiku |

---

##  Modele danych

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
    agreement_file: String,
    fte: Number,              // Wymiar etatu (domyślnie 1)
    absences: [{
      date: String,
      start_date: String,
      end_date: String,
      type: String,
      status: String,         // np. 'approved'
      note: String
    }]
  }
}
```

### Organization

```javascript
{
  name: String,               // Nazwa organizacji
  short_name: String,
  address: String,
  city: String,
  state: String,
  zip: String,
  country: String,
  tax_id: String,             // NIP
  logo: String,
  created_at: Date,
  updated_at: Date,
  settings: {
    availability_to_days: Number, // Domyślnie 15
    open_hours: { start: String, end: String },
    working_days: [Number],       // 0=Nd .. 6=Sob (domyślnie [1,2,3,4,5])
    shifts: [{ name: String, start: String, end: String }]
  }
}
```

### Shifts

```javascript
{
  organization: String,
  month: Number,
  year: Number,
  title: String,
  status: String,             // 'draft' | 'published'
  demand: Array,              // Zapotrzebowanie dzienne na zmiany
  schedule: Array,            // Dni z przypisanymi pracownikami
  created_by: String,
  created_at: Date,
  updated_by: String,
  updated_at: Date,
  published_at: Date
}
```

### Availability

```javascript
{
  user: ObjectId,             // Referencja do User
  username: String,
  organization: String,
  month: Number,
  year: Number,
  entries: [{
    day: Number,
    date: String,
    status: String,           // 'available' | 'unavailable' | 'shift' | 'custom' | ''
    shift_name: String,
    time_start: String,
    time_end: String,
    note: String
  }],
  general_note: String,
  submitted_at: Date,
  updated_at: Date
}
```

---

##  Autor

**Jan Dąbrowski**

Projekt inżynierski — Dyspoflex v1.0.0


