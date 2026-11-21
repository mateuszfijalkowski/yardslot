# Architektura YardSlot

> Dokument rośnie z projektem. Stan: E0B (szkielet). ERD i sekwencja rezerwacji z blokadą – E1.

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

## 5. Do uzupełnienia

- [ ] ERD (E1, po `schema.prisma`)
- [ ] Sekwencja rezerwacji z `pg_advisory_xact_lock` (E1)
- [ ] Przepływ uwierzytelniania (access + refresh w ciasteczkach, rotacja) (E1)
- [ ] Przepływ przypomnień (opóźniony job + sweeper) (E4)
