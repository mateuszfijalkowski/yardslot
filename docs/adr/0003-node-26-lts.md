# ADR 0003: Node.js 26 LTS

- Status: zaakceptowana
- Data: 2026-11-21

## Kontekst

Na stacji był Node 24.19 (gałąź „Krypton”, od października 2026 w fazie maintenance). Aktywną gałęzią
LTS jest Node 26 („Lithium”, 26.13.1). Projekt potrwa do stycznia 2027 i może być później rozwijany.

## Decyzja

- Node **26 LTS** wszędzie: stacja (winget, systemowo), CI (`.node-version`), obrazy Docker
  (`node:26.13.1-alpine3.24`). `engines.node >= 26`.
- Bez menedżera wersji (fnm) – jedna wersja na stacji, prostsza konfiguracja PowerShell.

## Konsekwencje

- Od Node 25 **corepack nie jest dołączany** do dystrybucji. Instalujemy go osobno
  (`npm i -g corepack`), także w Dockerfile, żeby pnpm był przypięty polem `packageManager`.
- Dostępne nowsze API (np. stabilny `require(esm)`, natywny `fetch`, `--env-file`).
