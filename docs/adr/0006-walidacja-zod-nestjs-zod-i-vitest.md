# ADR 0006: Walidacja wspólnymi schematami zod (`nestjs-zod` na NestJS 12) i Vitest w API

- Status: zaakceptowana
- Data: 2026-11-21

## Kontekst

Brief zakłada walidację i DTO generowane z **wspólnych schematów zod** (`packages/shared`) przez
`nestjs-zod`, z dokumentacją OpenAPI, oraz testy API w Jest. Przy starcie projektu:

1. `nestjs-zod` 5.6.0 (najnowszy) deklaruje peer `@nestjs/common ^10 || ^11` i `@nestjs/swagger ^7 || ^8 || ^11`
   – **NestJS 12 nie jest oficjalnie wspierany**, a integracja ze Swaggerem korzysta z wewnętrznych
   mechanizmów `@nestjs/swagger`.
2. NestJS 12 jest pakietem **ESM-only**. Jest obsługuje ESM tylko eksperymentalnie
   (`--experimental-vm-modules`). Oficjalny szablon ESM Nesta 12 (`@nestjs/schematics` 12.0.16, wariant
   `ts-esm`) używa **Vitesta**.

## Decyzja

**Walidacja – wariant A:** NestJS 12 + `nestjs-zod` 5.6 z jawnym dopuszczeniem peerów
(`peerDependencyRules.allowedVersions` w `pnpm-workspace.yaml`), zabezpieczone testem zgodności
`apps/api/test/nestjs-zod-compat.e2e-spec.ts`, który sprawdza wszystko, na czym polegamy:

- walidacja body i query przez globalny pipe → **HTTP 422** w formacie API
  `{ statusCode, code: 'VALIDATION_FAILED', message, details[] }`,
- konwersja typów query (`z.coerce`),
- serializacja odpowiedzi (`@ZodResponse`) **wycina pola spoza schematu** – ochrona przed wyciekiem danych,
- generowanie OpenAPI po `cleanupOpenApiDoc` (schematy wejścia, schematy wyjścia z sufiksem `_Output`
  i `additionalProperties: false`).

Wynik spike'a (21.11.2026): **wszystkie testy zielone** – wariant A przyjęty.

**Testy API – Vitest zamiast Jest** (+ Supertest dla e2e), zgodnie z oficjalnym szablonem ESM Nesta 12.
Vitest (Vite 8 / oxc) obsługuje `emitDecoratorMetadata`, więc DI Nesta działa w testach bez dodatkowych
transformerów. Cały monorepo ma jeden runner testów (shared, api, web).

## Plan B (gdyby test zgodności przestał przechodzić po aktualizacji)

Własna cienka integracja: `ZodValidationPipe` (~40 linii, `schema.safeParse` + 422) i dokumentacja
OpenAPI z natywnego `z.toJSONSchema()` (zod 4) podpinana przez `@ApiBody`/`@ApiResponse`.
Schematy w `packages/shared` pozostają bez zmian.

## Konsekwencje

- Odstępstwo od pierwotnego planu (Jest → Vitest) to świadoma decyzja.
- Przy każdej aktualizacji `nestjs-zod` / `@nestjs/swagger` CI uruchamia test zgodności.
- Komunikaty błędów pól są na razie z zod (EN); polskie komunikaty dojdą w E1.
