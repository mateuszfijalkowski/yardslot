# Architektura YardSlot

> Dokument rośnie z projektem. Stan: E1 (model danych, rezerwacja z blokadą, uwierzytelnianie).

## 1. Kontekst systemu (C4 – poziom 1)

```mermaid
flowchart LR
  guest["Gość / przewoźnik bez konta<br/>(rezerwacja przez formularz)"]
  carrier["Przewoźnik z kontem<br/>(CARRIER)"]
  dispatcher["Dyspozytor<br/>(DISPATCHER)"]
  gate["Ochrona / brama<br/>(GATE, tablet/telefon)"]
  admin["Administrator<br/>(ADMIN)"]

  ys(["YardSlot<br/>kalendarz awizacji"])
  mail[["Serwer SMTP<br/>(dev: Mailpit)"]]
  phone[["Kalendarz w telefonie<br/>(.ics)"]]

  guest -->|rezerwuje, zarządza linkiem| ys
  carrier -->|rezerwuje, historia, kierowcy| ys
  dispatcher -->|weryfikuje, przekłada, notatki| ys
  gate -->|check-in QR, check-out, no-show| ys
  admin -->|konfiguracja placu, firmy, OCP| ys
  ys -->|potwierdzenia, przypomnienia| mail
  mail -.->|załącznik .ics| phone
```

## 2. Kontenery (C4 – poziom 2)

```mermaid
flowchart TB
  browser["Przeglądarka<br/>React SPA (apps/web)"]

  subgraph server["Serwer / Docker"]
    nginx["nginx<br/>statyczny front + proxy /api"]
    api["API NestJS (apps/api)<br/>REST /api/v1, SSE, Swagger"]
    worker["Workery BullMQ<br/>(maile, przypomnienia)<br/>+ crony @nestjs/schedule"]
    pg[("PostgreSQL 18<br/>awizacje, konfiguracja,<br/>audyt")]
    redis[("Redis 8<br/>kolejki, pub/sub SSE,<br/>cache statystyk")]
  end

  smtp[["SMTP / Mailpit"]]

  browser -->|HTTPS, ciasteczka httpOnly| nginx
  nginx -->|/api| api
  api -->|Prisma, transakcje + advisory lock| pg
  api -->|joby, publish| redis
  worker -->|consume| redis
  worker --> pg
  worker -->|Nodemailer| smtp
  api -.->|SSE: availability.changed,<br/>appointment.*| browser
```

- **Dev:** `pnpm dev` – API (:3000) i Vite (:5173, proxy `/api`) lokalnie, infrastruktura w Dockerze.
- **Profil `full`:** API i front jako obrazy produkcyjne; nginx serwuje front i przekazuje `/api` (jeden origin).
- **Skalowalność:** API bezstanowe (sesje w bazie, tokeny w ciasteczkach) → wiele instancji za
  load balancerem; zdarzenia SSE rozsyłane między instancjami przez Redis pub/sub; ciężka praca
  (maile, przypomnienia) w kolejce BullMQ poza ścieżką żądania.

## 3. Struktura monorepo i zależności pakietów

```mermaid
flowchart LR
  shared["@yardslot/shared<br/>zod: schematy, enumy, VIN"]
  api["@yardslot/api"]
  web["@yardslot/web"]
  e2e["@yardslot/e2e"]
  shared --> api
  shared --> web
  e2e -. testuje .-> web
  e2e -. testuje .-> api
```

Te same schematy zod walidują formularze w przeglądarce i żądania na serwerze, a w API generują
dokumentację OpenAPI (ADR 0002, 0006).

## 4. Maszyna stanów awizacji

```mermaid
stateDiagram-v2
  [*] --> PENDING_VERIFICATION: gość rezerwuje
  [*] --> CONFIRMED: zweryfikowany przewoźnik<br/>(firma aktywna, umowa i OCP ważne)
  PENDING_VERIFICATION --> CONFIRMED: approve (dyspozytor)
  PENDING_VERIFICATION --> REJECTED: reject (powód wymagany)
  PENDING_VERIFICATION --> CANCELLED: cancel
  CONFIRMED --> CHECKED_IN: check-in (brama, QR/kod)
  CONFIRMED --> CANCELLED: cancel (przewoźnik do cutoff,<br/>personel z powodem)
  CONFIRMED --> NO_SHOW: brak przyjazdu po noShowAfterMinutes<br/>(cron lub ręcznie)
  CHECKED_IN --> COMPLETED: check-out
  REJECTED --> [*]
  CANCELLED --> [*]
  NO_SHOW --> [*]
  COMPLETED --> [*]
```

Każde przejście zapisywane jako `AppointmentEvent` (kto, kiedy, z jakiego statusu, na jaki, powód).
Statusy zajmujące pojemność placu: `PENDING_VERIFICATION`, `CONFIRMED`, `CHECKED_IN`
(`ACTIVE_APPOINTMENT_STATUSES` w `packages/shared`).

## 5. Model danych (ERD)

Źródło prawdy: `apps/api/prisma/schema.prisma`. Pola skrócone do najważniejszych; wszystkie
identyfikatory to UUIDv7, momenty w czasie to `timestamptz` (UTC).

```mermaid
erDiagram
  User ||--o{ Session : "sesje (rodziny refresh tokenów)"
  CarrierCompany ||--o{ User : "konta CARRIER"
  CarrierCompany ||--o{ CarrierDriver : kierowcy
  CarrierCompany ||--o{ CarrierTruck : lawety
  CarrierCompany ||--o{ Appointment : "awizacje przewoźnika"
  Yard ||--|{ OperatingHours : "7 dni tygodnia"
  Yard ||--o{ Closure : blokady
  Yard ||--o{ Appointment : awizacje
  Appointment ||--o{ AppointmentEvent : historia
  Appointment ||--o{ AppointmentNote : "notatki personelu"
  User ||--o{ AppointmentNote : autor
  User ||--o{ AppointmentEvent : "aktor (opcjonalny)"
  User ||--o{ AuditLog : "aktor (opcjonalny)"

  User {
    uuid id PK
    string email UK
    string passwordHash "argon2id"
    enum role "CARRIER|GATE|DISPATCHER|ADMIN"
    int failedLoginCount
    timestamptz lockedUntil
  }
  Session {
    uuid id PK
    string refreshTokenHash "SHA-256"
    string previousTokenHash "okno wyścigu kart"
    timestamptz expiresAt
    timestamptz revokedAt
  }
  CarrierCompany {
    uuid id PK
    string nip UK
    enum status "ACTIVE|SUSPENDED"
    date contractValidUntil
    date ocpValidUntil
  }
  Yard {
    uuid id PK
    string timezone "IANA"
    int maxConcurrentTrucks "null = bez limitu"
    int baseHandlingMinutes
    int minutesPerVehicle "null = stały czas"
    int slotGranularityMinutes
    int bookingHorizonDays
    int minLeadTimeHours
  }
  OperatingHours {
    int weekday "1-7, UK z yardId"
    int opensAtMinute
    int closesAtMinute
  }
  Closure {
    timestamptz startsAt
    timestamptz endsAt
    string reason
  }
  Appointment {
    uuid id PK
    string referenceNumber UK "YS-RRRR-NNNNNN"
    enum type "DELIVERY|PICKUP"
    enum status
    timestamptz startAt
    timestamptz endAt
    int vehicleCount
    string_array vins
    string checkInCode UK "do QR"
    string manageTokenHash UK
  }
  AppointmentEvent {
    enum action
    enum fromStatus
    enum toStatus
    string reason
    json metadata
  }
  AuditLog {
    string action
    string entityType
    string entityId
    json metadata "bez danych osobowych"
  }
```

Indeksy awizacji: `(yardId, startAt)`, `(status)`, `(carrierCompanyId, startAt)`.
Ograniczenia CHECK (migracja `init`): poprawność reguł placu, okien godzin, zakresów blokad
i awizacji, a dla PICKUP liczba VIN-ów = liczba aut.

## 6. Sekwencja rezerwacji z blokadą doradczą

ADR 0010. Dwa równoległe żądania na ten sam dzień wykonują się kolejno na etapie
„blokada → odczyt → zapis”. Drugie widzi zapis pierwszego.

```mermaid
sequenceDiagram
  autonumber
  participant A as Przewoźnik A
  participant B as Przewoźnik B
  participant API as API (AppointmentsService)
  participant DB as PostgreSQL

  par równolegle
    A->>API: POST /public/appointments (10:00)
    B->>API: POST /public/appointments (10:00)
  end
  API->>DB: BEGIN (A)
  API->>DB: pg_advisory_xact_lock(hash("plac:2026-12-02")) (A)
  API->>DB: BEGIN (B)
  API->>DB: pg_advisory_xact_lock(...) (B) – czeka
  API->>DB: SELECT aktywne awizacje + blokady dnia (A)
  Note over API: silnik: szczyt < limit → OK
  API->>DB: INSERT licznik + awizacja + zdarzenie (A)
  API->>DB: COMMIT (A) – blokada zwolniona
  API-->>A: 201 Created
  API->>DB: SELECT aktywne awizacje (B) – widzi zapis A
  Note over API: silnik: szczyt = limit → CAPACITY
  API->>DB: ROLLBACK (B)
  API-->>B: 409 SLOT_UNAVAILABLE + propozycje
```

## 7. Uwierzytelnianie: logowanie, odświeżenie, wykrycie ponownego użycia

ADR 0009.

```mermaid
sequenceDiagram
  autonumber
  participant P as Przeglądarka
  participant API as API
  participant DB as PostgreSQL

  P->>API: POST /auth/login {email, hasło}
  API->>DB: user + argon2id verify (blokada po 5 próbach)
  API->>DB: INSERT Session(refreshTokenHash = SHA-256(sekret))
  API-->>P: Set-Cookie ys_at (JWT 15 min), ys_rt (sessionId.sekret), ys_csrf
  P->>API: PATCH /appointments/:id + X-CSRF-Token
  API->>DB: weryfikacja JWT + sesja aktywna? (guard)
  API-->>P: 200
  Note over P: po 15 min: 401 SESSION_EXPIRED
  P->>API: POST /auth/refresh (ys_rt) + X-CSRF-Token
  API->>DB: UPDATE Session SET hash = nowy WHERE hash = stary
  API-->>P: nowe ys_at, ys_rt
  Note over P,API: atakujący użyje skradzionego starego ys_rt
  P->>API: POST /auth/refresh (stary sekret, > 15 s po rotacji)
  API->>DB: UPDATE Session SET revokedAt (REFRESH_TOKEN_REUSE) + AuditLog
  API-->>P: 401 REFRESH_TOKEN_REUSED – obie strony muszą zalogować się ponownie
```

## 8. Do uzupełnienia

- [ ] Przepływ przypomnień (opóźniony job + sweeper) (E4)
- [ ] Rozsyłanie zdarzeń SSE przez Redis pub/sub (E4)
