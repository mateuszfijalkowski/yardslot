# ADR 0005: NestJS 12 + Prisma 7 + PostgreSQL 18 (back-end)

- Status: zaakceptowana
- Data: 2026-11-21

## Kontekst

Back-end potrzebuje: REST API z dokumentacją OpenAPI, uwierzytelniania i RBAC, kolejki zadań (maile,
przypomnienia), cronów, SSE oraz – krytycznie – transakcji z blokadą przy rezerwacji, żeby równoległe
żądania nie przekroczyły limitu lawet na placu.

## Decyzja

- **NestJS 12** (Express 5 pod spodem): moduły, DI, guardy (`@Roles()`), pipe'y walidacji, gotowe
  integracje (`@nestjs/swagger`, `@nestjs/bullmq`, `@nestjs/schedule`, `@nestjs/throttler`). Nest 12 jest
  pakietem **ESM** – API kompilujemy jako ESM (`module: nodenext`).
- **Prisma 7.10** (ORM, migracje, typy generowane ze schematu). Tag `latest` pakietu `prisma` wskazuje
  na **8.0.0-rc** – świadomie zostajemy przy stabilnej 7.x. Zapytania wymagające `pg_advisory_xact_lock`
  i agregacje statystyk – przez `$queryRaw` z parametrami w transakcji interaktywnej.
- **PostgreSQL 18.7** – dojrzała gałąź (19.0 dopiero wydana); `timestamptz`, blokady doradcze,
  funkcje okienkowe do statystyk.

## Alternatywy

- **Express/Fastify bez frameworka** – więcej kodu infrastrukturalnego (DI, walidacja, dokumentacja).
- **NestJS 11 (tag `legacy`)** – pełna zgodność bibliotek, ale gałąź w trybie utrzymania.
- **TypeORM / Drizzle** – Prisma daje najlepsze typy i wygodne migracje; surowy SQL dostępny tam,
  gdzie potrzebny (blokady, agregacje).
- **MySQL** – brak blokad doradczych na poziomie transakcji w tak prostej formie.

## Konsekwencje

- Ekosystem Nesta częściowo jeszcze deklaruje peer `@nestjs/* ^11` (np. `nestjs-zod`) – patrz ADR 0006.
- Prisma 7 wymaga adaptera sterownika (`@prisma/adapter-pg`) i `prisma.config.ts` – konfiguracja w E1.
