# ADR 0002: Monorepo z pnpm workspaces i wspólnym pakietem `shared`

- Status: zaakceptowana
- Data: 2026-11-21

## Kontekst

Front-end i back-end muszą stosować **te same** reguły walidacji (np. format VIN, liczba aut, typy
awizacji) i te same typy danych. Osobne repozytoria wymuszałyby kopiowanie kodu lub publikowanie
pakietu, a rozjazd reguł między UI i API to typowe źródło błędów.

## Decyzja

- Jedno repozytorium, **pnpm workspaces**: `apps/api`, `apps/web`, `packages/shared`, `e2e`.
- `@yardslot/shared` (ESM, budowany `tsc` do `dist/`) zawiera schematy zod, enumy domenowe, typy DTO
  i walidację VIN. Importują go oba projekty (`workspace:*`).
- Wspólne wersje narzędzi (TypeScript, zod, Vitest, Vite) w **katalogu pnpm** (`catalog:` w
  `pnpm-workspace.yaml`) – jedna zmiana wersji obejmuje wszystkie pakiety.
- pnpm 12 domyślnie blokuje skrypty instalacyjne zależności; dopuszczamy/blokujemy je jawnie w
  `allowBuilds` (np. telemetria `@scarf/scarf` zablokowana).

## Alternatywy

- **npm/yarn workspaces** – wolniejsze instalacje, słabsza izolacja zależności (phantom dependencies).
- **Nx / Turborepo** – zbędna złożoność przy trzech pakietach; skrypty `pnpm -r` wystarczają.
- **Shared jako źródła TS importowane bezpośrednio** – prostsze w dev, ale Nest (ESM, `nodenext`)
  i Vite rozwiązują moduły inaczej; zbudowany `dist/` działa identycznie w obu i w Dockerze.

## Konsekwencje

- Przed typecheckiem/testami trzeba zbudować `shared` (robią to skrypty root: `pnpm test`, `pnpm dev`).
- W dev `pnpm dev` uruchamia `tsc --watch` dla `shared` równolegle z api i web.
- Obraz Dockera API powstaje przez `pnpm deploy --legacy --prod` (tylko produkcyjne zależności).
