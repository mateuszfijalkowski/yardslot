# YardSlot

**Arrival scheduling for a vehicle yard.** Car carriers book time slots to deliver or collect cars, dispatchers
manage the bookings, the gate checks trucks in with a QR code, and an administrator sets the yard's rules. The
interface is in Polish, and every name, company and vehicle in the demo data is made up.

![YardSlot: the booking calendar on a computer and the gate view on a phone](docs/images/hero.png)

## Why it is not just a calendar

A yard can handle only a few car carriers at once, and unloading takes longer the more cars a truck brings.
A free slot is therefore not a fixed box in a calendar. It is the result of rules the server checks on every
booking: opening hours, how many trucks fit at once, handling time per car, blocked periods and the carrier's
own status. The check and the save happen in one transaction under a PostgreSQL advisory lock, so two carriers
booking the same slot at the same moment cannot both get it.

## What it does

| Role              | What they can do                                                                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Carrier**       | Sees availability by day, week or month and books a delivery or pickup in five steps, with VIN validation. Manages their bookings, fleet and company details.                               |
| **Dispatcher**    | Works from a yard calendar where bookings are moved by drag and drop, plus a verification queue, a filterable list, booking details with internal notes and change history, and CSV export. |
| **Gate**          | Checks trucks in by code or by scanning the QR code from the confirmation email, records departures and marks vehicles that were not taken. Built for a phone or tablet outdoors.           |
| **Administrator** | Sets opening hours, capacity, handling times and blocked periods, manages user and carrier accounts, and browses the audit log.                                                             |

Also:

- **Carrier verification.** A booking is confirmed automatically when the carrier's contract and insurance are
  valid. A carrier with expired documents or a suspended company is blocked. The yard can require a
  dispatcher's approval for every booking instead.
- **Background jobs.** They mark no-shows automatically, send arrival reminders, anonymise personal data after
  the retention period and warn about insurance that is about to expire.
- **Accounts.** A new account gets a temporary password, which must be changed at the first sign-in. Sign-in
  attempts are rate-limited. Company tax IDs (NIP) and VINs are checked against their checksum and format.
- **Live updates.** Every open calendar and list refreshes on its own when something changes.
- **Statistics.** Bookings per day, a heat map of yard load, punctuality, booking lead time and the most active
  carriers. The charts are drawn without a chart library, and each one can also be shown as a table.
- **Interface.** It has its own design system, light and dark themes, and layouts for desktop, tablet and phone.

### Emails

The carrier hears about every step of a booking by email:

- **When a booking changes.** There is an email when it is received, confirmed, rejected (with the reason),
  rescheduled (with the previous time shown) or cancelled (with the reason).
- **Before arrival.** A reminder goes out 24 hours before the truck is due. It is rescheduled automatically when
  the booking moves.

Each email also brings attachments and links:

- **Calendar file.** The confirmation carries the QR code for the gate and an `.ics` file. Rescheduling updates
  the same calendar entry instead of adding a new one, and carriers can download the file from their panel too.
- **Link back.** Every email links to the booking in the carrier's panel.

Administrators get a daily email listing carriers whose insurance (OCP) expires within 14 days.

Emails are sent from a BullMQ queue. A failed send is retried up to six times, with growing delays. A queued
job holds only the booking's ID, so no personal data sits in Redis. The content is built at send time from the
booking's current state. Any SMTP server works. In development, Mailpit catches every email.

<table>
  <tr>
    <td><img src="docs/images/verification-queue.png" alt="The dispatcher's verification queue"></td>
    <td><img src="docs/images/stats.png" alt="The statistics panel"></td>
  </tr>
  <tr>
    <td align="center">Verification queue</td>
    <td align="center">Statistics</td>
  </tr>
</table>

## How it is built

| Part                       | Technology                                                                                               |
| -------------------------- | -------------------------------------------------------------------------------------------------------- |
| Front end (`apps/web`)     | React 19, Vite, TypeScript, SCSS Modules, FullCalendar (MIT plugins only), TanStack Query                |
| Back end (`apps/api`)      | NestJS, Prisma, PostgreSQL, Redis with BullMQ, OpenAPI (Swagger)                                         |
| Shared (`packages/shared`) | zod schemas, used by both the API and the forms                                                          |
| Tests                      | Vitest, Supertest, and Playwright on desktop, iPad, Pixel and iPhone with automated accessibility checks |
| Infrastructure             | pnpm workspaces, Docker Compose, GitHub Actions                                                          |

- **Sessions.** Tokens live in `httpOnly` cookies, and requests are protected against CSRF. The API is
  rate-limited, with a stricter limit on sign-in.
- **Validation.** One set of zod schemas validates both the forms and the API.
- **Live updates.** Server-sent events reach every API instance through Redis pub/sub.
- **Logs.** They are structured JSON and contain no personal data.
- **Production image.** It ships with a Content Security Policy, and CI checks that policy as well as the
  dependencies.
- **Design decisions.** Each one is recorded as an [architecture decision record](docs/adr/) (in Polish), along
  with [architecture diagrams](docs/architektura.md), the [API](docs/api.md) and a
  [security review against OWASP Top 10](docs/bezpieczenstwo.md).

## Running it

You need Node.js 26, pnpm 12 and Docker.

```sh
git clone https://github.com/mateuszfijalkowski/yardslot.git && cd yardslot
cp .env.example .env
pnpm install
pnpm infra:up && pnpm codegen     # PostgreSQL, Redis and Mailpit in Docker
pnpm db:deploy && pnpm db:seed    # migrations and demo data
pnpm dev                          # http://localhost:5173
```

Sign in as `przewoznik1@example.com` (carrier), `dyspozytor@yardslot.test` (dispatcher), `brama@yardslot.test`
(gate) or `admin@yardslot.test` (administrator), with the password from `SEED_DEMO_PASSWORD` in `.env`. Emails
land in Mailpit at http://localhost:8025, and the API documentation is at http://localhost:3000/api/docs.

To run the production images instead, use `docker compose --profile full up -d --build`. The app is then served
at http://localhost:8080.

The main commands are `pnpm test`, `pnpm test:e2e:api`, `pnpm test:e2e`, `pnpm lint` and `pnpm typecheck`. The
full list is in `package.json`.

## Status

YardSlot is still being developed.

## Copyright

© Mateusz Fijałkowski. All rights reserved. The code is public so it can be read. No licence is granted to use,
copy or deploy it, so please get in touch first.
