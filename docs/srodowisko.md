# Środowisko deweloperskie – YardSlot

> Etap E0A (21.11.2026). Stan stacji roboczej po audycie i instalacji.

## 1. Stacja robocza

| Parametr | Wartość                                                                  |
| -------- | ------------------------------------------------------------------------ |
| System   | Windows 11 Home 10.0.26200                                               |
| CPU      | Intel Core i5-11400F (6 rdzeni / 12 wątków), VT-x + SLAT włączone w UEFI |
| RAM      | 16 GB (z czego WSL2/Docker: limit 6 GB)                                  |
| Powłoka  | Windows PowerShell 5.1 (VS Code), Git Bash dostępny pomocniczo           |

## 2. Narzędzia

| Narzędzie         | Wersja                         | Do czego służy w projekcie                                                                                          |
| ----------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| winget            | 1.29.380                       | Instalacja i aktualizacja narzędzi z linii poleceń (powtarzalny proces instalacji).                                 |
| Git               | 2.56.1                         | Kontrola wersji, Conventional Commits.                                                                              |
| GitHub CLI (`gh`) | 2.105.0                        | Prywatne repo, PR-y, podgląd przebiegów GitHub Actions z terminala.                                                 |
| Node.js           | 26.13.1 (Active LTS „Lithium”) | Środowisko uruchomieniowe API (NestJS), narzędzi buildowych (Vite) i testów. Ta sama wersja w obrazach Docker i CI. |
| npm               | 11.20.0                        | Tylko do instalacji corepacka globalnie. Projekt używa pnpm.                                                        |
| corepack          | 0.36.0                         | Przypina wersję pnpm z pola `packageManager` w `package.json`.                                                      |
| pnpm              | 12.21.0                        | Menedżer pakietów i workspaces monorepo (`apps/*`, `packages/*`). Szybki, oszczędny na dysku, ścisłe zależności.    |
| WSL               | 3.0.5 (jądro 6.18.58.1)        | Backend wirtualizacji dla Docker Desktop.                                                                           |
| Docker Desktop    | 4.99 (Engine 29.9.3)           | Lokalna infrastruktura: PostgreSQL, Redis, Mailpit; później obrazy `api` i `web`.                                   |
| Docker Compose    | v5.7.0                         | Uruchamianie całej infrastruktury jednym poleceniem (`docker compose up -d`).                                       |
| VS Code           | 1.147.0                        | Edytor.                                                                                                             |

### Obrazy Docker (pobrane i przetestowane)

| Obraz                   | Rola                                                   | Test dymny                             |
| ----------------------- | ------------------------------------------------------ | -------------------------------------- |
| `postgres:18.7-alpine`  | baza danych                                            | `select version()` → PostgreSQL 18.7   |
| `redis:8.10-alpine`     | kolejki BullMQ, pub/sub SSE, cache statystyk           | `redis-cli ping` → `PONG`, v8.10.3     |
| `axllent/mailpit:v1.34` | przechwytywanie maili w dev (UI `:8025`, SMTP `:1025`) | `GET /api/v1/info` → HTTP 200, v1.34.0 |

PostgreSQL 18 zamiast świeżo wydanej 19.0, bo to dojrzała gałąź (18.7) z pełnym wsparciem narzędzi.

### Rozszerzenia VS Code

| Rozszerzenie      | ID                                | Po co                                            |
| ----------------- | --------------------------------- | ------------------------------------------------ |
| ESLint            | `dbaeumer.vscode-eslint`          | błędy lintera w edytorze                         |
| Prettier          | `esbenp.prettier-vscode`          | formatowanie przy zapisie                        |
| Prisma            | `prisma.prisma`                   | składnia i formatowanie `schema.prisma`          |
| Container Tools   | `ms-azuretools.vscode-containers` | podgląd kontenerów i logów, `docker-compose.yml` |
| Playwright Test   | `ms-playwright.playwright`        | uruchamianie i debugowanie testów E2E            |
| Vitest            | `vitest.explorer`                 | testy front-endu w panelu Testing                |
| SCSS IntelliSense | `mrmlnc.vscode-scss`              | podpowiedzi zmiennych i mixinów design systemu   |
| GitHub Actions    | `github.vscode-github-actions`    | walidacja workflow CI                            |
| Markdown Mermaid  | `bierner.markdown-mermaid`        | podgląd diagramów w `docs/architektura.md`       |
| EditorConfig      | `editorconfig.editorconfig`       | spójne wcięcia i końce linii                     |
| DotENV            | `mikestead.dotenv`                | składnia plików `.env`                           |
| Error Lens        | `usernamehw.errorlens`            | błędy inline (opcjonalne)                        |

### Wybrane wersje kluczowych bibliotek (do ADR w E0B)

Sprawdzone `npm view` 21.11.2026:

- **TypeScript 6.0.3, nie 7.0.2.** TS 7 (natywny kompilator) jest oznaczony `latest`, ale typescript-eslint wymaga `<6.1`, ts-jest `<7`, a `@nestjs/cli` przypina `~6.0.2`.
- **Prisma 7.10.1, nie 8.0.0-rc.34.** Tag `latest` pakietu `prisma` wskazuje na wersję RC. `@prisma/client` ma `latest` = 7.10.1.
- React 19.3.1, Vite 8.3.8, NestJS 12.6.0, FullCalendar 7.1.5 (wymaga `temporal-polyfill`), zod 4.6.7, nestjs-zod 5.6.0, TanStack Query 5.108.2, React Router 8.5.2, BullMQ 6.7.8, Vitest 5.1.1, Jest 30.5.2, Playwright 1.65.1, ESLint 10.15.0.

## 3. Konfiguracja

| Element                                  | Ustawienie                                             | Powód                                                                                                 |
| ---------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `git config --global user.name`          | Mateusz Fijałkowski                                    | autor commitów                                                                                        |
| `git config --global user.email`         | `93086272+mateuszfijalkowski@users.noreply.github.com` | adres GitHub `noreply` – brak prywatnego/służbowego maila w historii                                  |
| `git config --global core.autocrlf`      | `false`                                                | instalator Git dla Windows ustawia systemowo `true`; końce linii (LF) wymusza `.gitattributes` w repo |
| `git config --global init.defaultBranch` | `main`                                                 |                                                                                                       |
| `%USERPROFILE%\.wslconfig`               | `memory=6GB`, `processors=6`, `swap=4GB`               | Docker nie zabiera całej pamięci hosta                                                                |
| PowerShell ExecutionPolicy (CurrentUser) | `RemoteSigned`                                         | shimy `pnpm.ps1` / `corepack.ps1` muszą się uruchamiać                                                |
| BCD `hypervisorlaunchtype`               | `Auto`                                                 | bez tego hypervisor (a więc WSL2) nie startuje                                                        |

Porty projektu (5432, 6379, 1025, 8025, 3000, 5173) były wolne w momencie audytu. Zostają domyślne, ale i tak trafią do `.env`.

## 4. Kroki instalacji (w kolejności wykonania)

1. Audyt: `winget --version`, `git --version`, `node --version`, `wsl --status`, `code --list-extensions`, `Get-NetTCPConnection` dla portów, `Win32_Processor.VirtualizationFirmwareEnabled`.
2. Rozszerzenia VS Code: `code --install-extension <id>` (ID zweryfikowane w Marketplace).
3. Node.js 24.19 → 26.13.1: `winget upgrade --id OpenJS.NodeJS.LTS --exact`.
4. corepack i pnpm: `npm i -g corepack@latest`, `corepack enable pnpm`, `corepack install -g pnpm@12.21.0`.
5. `Set-ExecutionPolicy RemoteSigned -Scope CurrentUser`.
6. Git 2.55 → 2.56.1: `winget upgrade --id Git.Git --exact`; GitHub CLI: `winget install --id GitHub.cli --exact`.
7. `git config --global` (name, autocrlf, defaultBranch).
8. WSL (terminal administratora): `wsl --install --no-distribution`, potem restart.
9. Docker Desktop: `winget install --id Docker.DockerDesktop --exact`; `.wslconfig`.
10. Włączenie hypervisora (terminal administratora): `bcdedit /set hypervisorlaunchtype auto`, potem restart.
11. Pierwsze uruchomienie Docker Desktop (warunki, backend WSL2) → „Engine running”.
12. `docker run --rm hello-world`, `docker pull` trzech obrazów, test dymny kontenerów.
13. `gh auth login` (przeglądarka), `git config --global user.email` (noreply).

## 5. Problemy i rozwiązania

| Problem                                                                                                                                                                  | Przyczyna                                                                                                                                                             | Rozwiązanie                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Po aktualizacji do Node 26 brak polecenia `corepack`                                                                                                                     | Od Node 25 corepack nie jest dołączany do dystrybucji.                                                                                                                | `npm i -g corepack@latest` (instaluje do `%APPDATA%\npm`, bez uprawnień administratora), potem `corepack enable pnpm`. |
| Ryzyko „running scripts is disabled” przy `pnpm` w PowerShell                                                                                                            | Polityka wykonywania nieustawiona = domyślnie `Restricted` na Windows klienckim; npm/pnpm instalują shimy `.ps1`.                                                     | `Set-ExecutionPolicy RemoteSigned -Scope CurrentUser`.                                                                 |
| Git konwertowałby LF→CRLF                                                                                                                                                | Instalator Git ustawia systemowo `core.autocrlf=true`.                                                                                                                | Globalnie `core.autocrlf=false` + `.gitattributes` (`* text=auto eol=lf`) w repo.                                      |
| Automatyczne `wsl --install` przez `Start-Process -Verb RunAs` zakończyło się kodem 1 bez logu                                                                           | Podniesiony proces nie wykonał polecenia (UAC/cytowanie argumentów).                                                                                                  | Polecenie uruchomione ręcznie w Terminalu (administrator).                                                             |
| Po instalacji WSL: „Nie można uruchomić protokołu WSL2, ponieważ wirtualizacja nie jest włączona” mimo VT-x w UEFI i włączonego składnika „Platforma maszyny wirtualnej” | W magazynie rozruchowym (BCD) brakowało wpisu `hypervisorlaunchtype`; bez niego Windows nie uruchamia hypervisora (`Win32_ComputerSystem.HypervisorPresent = False`). | `bcdedit /set hypervisorlaunchtype auto` + pełny restart → `HypervisorPresent = True`, WSL2 i Docker działają.         |
| Myląca diagnoza `bcdedit ... \| findstr hypervisor` – pusty wynik                                                                                                        | Pusty wynik oznacza albo brak wpisu, albo brak uprawnień (komunikat o odmowie dostępu też zostałby odfiltrowany).                                                     | Najpierw `bcdedit /enum "{current}"` bez filtra.                                                                       |
| `gh auth status`: niezalogowany, mimo logowania do GitHuba                                                                                                               | Logowanie w VS Code / Git Credential Manager to co innego niż logowanie GitHub CLI.                                                                                   | Osobne `gh auth login`.                                                                                                |

## 6. Weryfikacja końcowa (21.11.2026)

Lista kontrolna uruchomiona w świeżym procesie PowerShell (bez dziedziczonego PATH):

```
winget           v1.29.380
Git              2.56.1.windows.1
Node.js          v26.13.1
npm              11.20.0
corepack         0.36.0
pnpm             12.21.0
WSL              3.0.5.0
Docker Engine    29.9.3
Docker Compose   5.7.0
GitHub CLI       2.105.0
VS Code          1.147.0
gh auth          zalogowany
Hypervisor       True
git identity     Mateusz Fijałkowski <93086272+mateuszfijalkowski@users.noreply.github.com>
autocrlf         false
ExecPolicy(CU)   RemoteSigned
obrazy           postgres:18.7-alpine, redis:8.10-alpine, axllent/mailpit:v1.34
porty            5432, 6379, 1025, 8025, 3000, 5173 – wolne
rozszerzenia     12/12
```

## 7. Narzędzia dodawane później

| Narzędzie                                   | Etap                               | Instalacja                                                                                                  |
| ------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Przeglądarki Playwright (Chromium, WebKit)  | E0B, po dodaniu `@playwright/test` | `pnpm exec playwright install chromium webkit`                                                              |
| k6 lub autocannon (test obciążeniowy)       | E5                                 | autocannon jako devDependency (`pnpm add -D autocannon`) lub `winget install GrafanaLabs.k6` (decyzja w E5) |
| `pnpm run doctor` (`scripts/check-env.mjs`) | ✅ E0B                             | wersje narzędzi, Docker, `.env`, porty, stan usług (`pnpm doctor` to wbudowane polecenie pnpm)              |

