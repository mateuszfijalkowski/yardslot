# Architektura YardSlot

> Stan: E6 (finalizacja). Diagramy w Mermaid – GitHub i VS Code renderują je bezpośrednio. Decyzje: [ADR](adr/).

## 1. Kontekst systemu (C4 – poziom 1)

```mermaid
flowchart LR
  carrier["Przewoźnik z kontem<br/>(CARRIER)"]
  dispatcher["Dyspozytor<br/>(DISPATCHER)"]
  gate["Ochrona / brama<br/>(GATE, tablet/telefon)"]
  admin["Administrator<br/>(ADMIN)"]

  ys(["YardSlot<br/>kalendarz awizacji<br/>(tylko po zalogowaniu)"])
  mail[["Serwer SMTP<br/>(dev: Mailpit – skrzynka testowa)"]]
  phone[["Kalendarz w telefonie<br/>(.ics)"]]

  carrier -->|"rezerwuje (tylko z kontem – ADR 0015), historia, kierowcy"| ys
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
    api["API NestJS (apps/api)<br/>REST /api/v1, SSE, Swagger<br/>logi pino (JSON)"]
    worker["Workery BullMQ (w procesie API<br/>albo osobnych instancjach)<br/>maile, przypomnienia,<br/>zadania cykliczne"]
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
- **Profil `full`:** API i front jako obrazy produkcyjne; nginx serwuje front z nagłówkami
  bezpieczeństwa (CSP) i przekazuje `/api` (jeden origin) – szczegóły w §11.
- **Skalowalność:** API bezstanowe (sesje w bazie, tokeny w ciasteczkach) → wiele instancji za
  load balancerem; zdarzenia SSE rozsyłane między instancjami przez Redis pub/sub; ciężka praca
  (maile, przypomnienia) w kolejce BullMQ poza ścieżką żądania; wyniki statystyk w cache Redis.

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
  [*] --> CONFIRMED: przewoźnik rezerwuje<br/>(firma aktywna, umowa i OCP ważne)
  [*] --> PENDING_VERIFICATION: jw., gdy plac wymaga<br/>zatwierdzenia (requireDispatcherApproval)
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
identyfikatory to UUIDv7, momenty w czasie to `timestamptz` (UTC), daty ważności to `date`.

```mermaid
erDiagram
  User ||--o{ Session : "sesje (rodziny refresh tokenów)"
  CarrierCompany ||--o{ User : "konta CARRIER"
  CarrierCompany ||--o{ CarrierDriver : kierowcy
  CarrierCompany ||--o{ CarrierTruck : lawety
  CarrierCompany ||--o{ Appointment : "awizacje (wymagane)"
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
    bool mustChangePassword "hasło tymczasowe"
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
    string nip UK "suma kontrolna"
    enum status "ACTIVE|SUSPENDED"
    date contractValidUntil
    date ocpValidUntil
    date ocpWarningSentFor "ostrzeżenie raz na polisę"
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
    int cancellationCutoffHours
    int noShowAfterMinutes
    int personalDataRetentionDays "RODO"
    bool requireDispatcherApproval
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
    uuid carrierCompanyId FK
    enum type "DELIVERY|PICKUP"
    enum status
    timestamptz startAt
    timestamptz endAt
    int vehicleCount
    string_array vins
    string checkInCode UK "do QR"
    int icsSequence "wersja w .ics"
    timestamptz reminderSentAt "idempotencja"
    timestamptz anonymizedAt "RODO"
  }
  AppointmentEvent {
    enum actorType "USER|SYSTEM"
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

Indeksy awizacji: `(yardId, startAt)`, `(status)`, `(carrierCompanyId, startAt)` – plany zapytań na
100 tys. wierszy i odrzucony indeks `(startAt, id)`. Ograniczenia CHECK (migracja
`init`): poprawność reguł placu, okien godzin, zakresów blokad i awizacji, a dla PICKUP liczba
VIN-ów = liczba aut. Numer referencyjny z licznika rocznego `ReferenceCounter` (w transakcji
rezerwacji).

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
    A->>API: POST /carrier/appointments (10:00)
    B->>API: POST /carrier/appointments (10:00)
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

## 8. Powiadomienia: zdarzenia domenowe, kolejka, przypomnienia

ADR 0012, 0014. Serwis awizacji nie wie nic o mailach – po commicie publikuje zdarzenie, a kanały
(`NotificationChannel`, punkt rozszerzenia) zlecają zadania w kolejce. Worker doczytuje aktualny
stan awizacji, więc nieaktualny mail (np. potwierdzenie po anulowaniu) jest pomijany.

```mermaid
sequenceDiagram
  autonumber
  participant S as AppointmentsService
  participant E as DomainEvents
  participant N as EmailChannel / ReminderScheduler
  participant Q as Redis (BullMQ)
  participant W as MailWorker
  participant DB as PostgreSQL
  participant M as SMTP (dev: Mailpit)

  S->>DB: transakcja: awizacja CONFIRMED + zdarzenie
  S->>E: publish(created, id) – po COMMIT
  E->>N: zdarzenie (tylko identyfikatory)
  N->>Q: zadanie „mail CONFIRMED” (6 prób, backoff 30 s)
  N->>Q: zadanie „REMINDER” opóźnione do startu − 24 h
  Q->>W: zadanie
  W->>DB: aktualny stan awizacji i placu
  Note over W: status nadal CONFIRMED? – inaczej pomiń
  W->>M: HTML + tekst, QR (cid), plik .ics
  Note over Q,W: sweeper co 15 min dosyła przypomnienia,<br/>których zadanie przepadło (reminderSentAt)
```

## 9. Odświeżanie na żywo (SSE + Redis pub/sub)

ADR 0013, 0015. Wiadomości nie zawierają danych – klient po zdarzeniu odświeża zapytania REST
(TanStack Query), gdzie obowiązuje zwykła kontrola uprawnień.

```mermaid
sequenceDiagram
  autonumber
  participant B1 as Przeglądarka dyspozytora
  participant A1 as API instancja 1
  participant R as Redis (kanał yardslot:live)
  participant A2 as API instancja 2
  participant B2 as Przeglądarka przewoźnika

  B1->>A1: GET /staff/events (EventSource, ciasteczko sesji)
  B2->>A2: GET /availability/events
  A1-->>B1: ready, ping co 25 s
  Note over A2: przewoźnik rezerwuje termin (instancja 2)
  A2->>R: PUBLISH appointment.changed, availability.changed
  R-->>A1: wiadomość
  R-->>A2: wiadomość
  A1-->>B1: appointment.changed {id, status, dates}
  A2-->>B2: availability.changed {yardId, date}
  B1->>A1: GET /appointments… (odświeżenie listy)
```

## 10. Zadania cykliczne

ADR 0014 – harmonogramy BullMQ (`upsertJobScheduler`), bez osobnej biblioteki cron; przy wielu
instancjach każde zadanie wykonuje się raz.

| Zadanie                   | Kiedy       | Co robi                                                              |
| ------------------------- | ----------- | -------------------------------------------------------------------- |
| `no-show-sweep`           | co 5 min    | CONFIRMED po `noShowAfterMinutes` od startu → NO_SHOW (aktor SYSTEM) |
| `reminder-sweep`          | co 15 min   | dosyła przypomnienia 24 h, których zadanie przepadło                 |
| `anonymize-personal-data` | codz. 03:00 | po `personalDataRetentionDays` usuwa kontakt, kierowcę, uwagi        |
| `ocp-warnings`            | codz. 07:00 | mail do adminów: OCP wygasa w ciągu 14 dni (raz na polisę)           |

## 11. Wdrożenie (Docker Compose)

```mermaid
flowchart LR
  user["Przeglądarka"] -->|":8080"| web

  subgraph compose["docker compose --profile full"]
    web["web: nginx<br/>front (build Vite) + CSP<br/>proxy /api, SSE bez buforowania"]
    api["api: Node 26<br/>NestJS + workery"]
    migrate["migrate: prisma migrate deploy<br/>(jednorazowo przed api)"]
    pg[("postgres:18")]
    redis[("redis:8")]
    mailpit["mailpit<br/>(SMTP testowy, UI :8025)"]
  end

  web --> api
  migrate --> pg
  api --> pg
  api --> redis
  api -->|SMTP| mailpit
```

W trybie deweloperskim (`pnpm infra:up`) w kontenerach działają tylko `postgres`, `redis` i `mailpit`,
a API i front uruchamia `pnpm dev`. Porty wystawione wyłącznie na `127.0.0.1`; kontenery bez roota.

## 12. Moduły API

```mermaid
flowchart TB
  auth["auth<br/>sesje, RBAC, CSRF"]
  users["users<br/>konta (admin)"]
  carriers["carriers<br/>firmy, OCP, flota"]
  yards["yards<br/>reguły, godziny, blokady"]
  availability["availability<br/>silnik dostępności"]
  appointments["appointments<br/>rezerwacja, stany, brama"]
  events(["events<br/>zdarzenia domenowe"])
  notifications["notifications<br/>kanały, kolejka maili"]
  live["live<br/>SSE"]
  maintenance["maintenance<br/>zadania cykliczne"]
  stats["stats<br/>agregacje + cache"]
  audit["audit<br/>log audytowy"]

  appointments --> availability
  appointments --> yards
  appointments --> carriers
  availability --> yards
  appointments --> events
  yards --> events
  events --> notifications
  events --> live
  maintenance --> appointments
  maintenance --> notifications
  stats --> yards
  auth --> audit
  appointments --> audit
```
