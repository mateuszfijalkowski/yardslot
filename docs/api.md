# API – przegląd

- Dokumentacja interaktywna (Swagger UI): **http://localhost:3000/api/docs** (dev),
  JSON OpenAPI: `/api/docs-json`. W profilu `full`: http://localhost:8080/api/docs.
- Prefiks endpointów biznesowych: **`/api/v1`**. Endpoint stanu bez wersji: `/api/health`.
- Format: JSON (`application/json`, limit body 64 kB).

## Uwierzytelnianie (ADR 0009)

1. `POST /api/v1/auth/login` ustawia ciasteczka httpOnly `ys_at` (access, 15 min) i `ys_rt` (refresh,
   tylko ścieżka `/api/v1/auth`) oraz czytelne dla JS `ys_csrf`.
2. Każde żądanie **zmieniające stan** (POST/PUT/PATCH/DELETE) w zalogowanej sesji wymaga nagłówka
   `X-CSRF-Token` z wartością ciasteczka `ys_csrf`. Wyjątek: logowanie.
3. Po `401 SESSION_EXPIRED` front wywołuje `POST /auth/refresh`. Gdy dostanie `409 REFRESH_RACE`,
   bo inna karta odświeżyła sesję w tym samym czasie, ponawia żądanie.
4. Wszystko poza trasami publicznymi wymaga logowania (deny by default). ADMIN ma dostęp do wszystkiego.

## Konwencje

| Element                         | Zasada                                                                                                                                                    |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format błędu                    | `{ statusCode, code, message, details? }` – `message` po polsku, `code` stały (do obsługi w kodzie)                                                       |
| Błąd walidacji                  | **422** `VALIDATION_FAILED`, `details: [{ path, code, message }]`                                                                                         |
| Konflikt terminu                | **409** `SLOT_UNAVAILABLE`, `details: { reason, suggestions: [{ startAt, endAt, remainingCapacity }] }`                                                   |
| Niedozwolona zmiana statusu     | **409** `INVALID_STATUS_TRANSITION`, `details: { error, status }`                                                                                         |
| Uwierzytelnienie / uprawnienia  | 401 `UNAUTHENTICATED` · `SESSION_EXPIRED` · `INVALID_CREDENTIALS` · `ACCOUNT_LOCKED`; 403 `FORBIDDEN` · `CSRF_TOKEN_INVALID` · `PASSWORD_CHANGE_REQUIRED` |
| Przewoźnik bez ważnej umowy/OCP | **409** `CARRIER_NOT_ELIGIBLE`, `details: { problems: [SUSPENDED, CONTRACT_EXPIRED, OCP_EXPIRED] }`                                                       |
| Link zarządzania                | 404 `NOT_FOUND` (nieznany token), 410 `LINK_EXPIRED` (wygasły lub dane usunięte)                                                                          |
| Limit żądań                     | 429 `TOO_MANY_REQUESTS` (logowanie 10/min, formularz publiczny 10/min, ogólnie 300/min na IP)                                                             |
| Paginacja                       | `?page=&pageSize=` (maks. 100) → `{ items, page, pageSize, total }`                                                                                       |
| Daty                            | ISO 8601 ze strefą (`2026-12-01T08:00:00+01:00`); dni `YYYY-MM-DD` w strefie placu                                                                        |
| Odpowiedzi                      | serializowane przez schemat zod – pola spoza schematu są wycinane                                                                                         |

Powody `SLOT_UNAVAILABLE`: `IN_PAST_OR_TOO_SOON`, `BEYOND_HORIZON`, `OFF_GRID`,
`OUTSIDE_OPERATING_HOURS`, `CLOSURE`, `CAPACITY`.

## Endpointy

Stan na E4.

| Metoda           | Ścieżka (`/api/v1` …)                            | Opis                                                                          | Dostęp               | Etap   |
| ---------------- | ------------------------------------------------ | ----------------------------------------------------------------------------- | -------------------- | ------ |
| GET              | `/api/health`                                    | stan aplikacji i bazy                                                         | publiczny            | ✅ E0B |
| POST             | `/auth/login` · `/auth/refresh` · `/auth/logout` | sesja w ciasteczkach, rotacja refresh tokenu                                  | publiczny (+CSRF)    | ✅ E1  |
| GET              | `/auth/me`                                       | zalogowany użytkownik                                                         | zalogowany           | ✅ E1  |
| POST             | `/auth/change-password`                          | zmiana hasła (unieważnia inne sesje)                                          | zalogowany           | ✅ E1  |
| GET              | `/public/yard`                                   | plac: godziny, siatka, horyzont, maks. aut                                    | publiczny            | ✅ E1  |
| GET              | `/public/availability?from&to&vehicleCount`      | poziomy zajętości dni (bez danych osobowych)                                  | publiczny            | ✅ E1  |
| GET              | `/public/availability/slots?date&vehicleCount`   | możliwe godziny startu                                                        | publiczny            | ✅ E1  |
| POST             | `/public/appointments`                           | rezerwacja gościa (transakcja + blokada, honeypot)                            | publiczny            | ✅ E1  |
| GET              | `/yards` · `/yards/:id` · `/yards/:id/closures`  | konfiguracja placu, blokady                                                   | GATE, DISPATCHER     | ✅ E1  |
| PATCH            | `/admin/yards/:id`                               | dane i reguły placu (audyt)                                                   | ADMIN                | ✅ E1  |
| PUT              | `/admin/yards/:id/operating-hours`               | godziny pracy (tydzień)                                                       | ADMIN                | ✅ E1  |
| POST/DEL         | `/admin/yards/:id/closures[/:closureId]`         | blokady                                                                       | ADMIN                | ✅ E1  |
| GET              | `/appointments`                                  | lista: filtry, wyszukiwarka, sortowanie, paginacja                            | GATE, DISPATCHER     | ✅ E1  |
| GET/PATCH        | `/appointments/:id`                              | szczegóły / edycja i przełożenie (PATCH: DISPATCHER)                          | GATE, DISPATCHER     | ✅ E1  |
| POST             | `/appointments/:id/{approve,reject,cancel}`      | weryfikacja i anulowanie (powód przy reject/cancel)                           | DISPATCHER           | ✅ E1  |
| POST             | `/appointments/:id/{check-in,check-out,no-show}` | obsługa bramy                                                                 | GATE, DISPATCHER     | ✅ E1  |
| GET/POST         | `/appointments/:id/notes`                        | notatki wewnętrzne                                                            | GATE, DISPATCHER     | ✅ E1  |
| GET              | `/appointments/:id/history`                      | historia zdarzeń                                                              | GATE, DISPATCHER     | ✅ E1  |
| GET              | `/appointments/calendar?from&to&includeInactive` | lekka lista do kalendarza (bez paginacji, maks. 62 dni)                       | GATE, DISPATCHER     | ✅ E2b |
| GET              | `/carriers`                                      | firmy przewozowe do filtrów                                                   | GATE, DISPATCHER     | ✅ E2b |
| POST             | `/gate/check-in`                                 | wjazd po kodzie z QR                                                          | GATE, DISPATCHER     | ✅ E1  |
| GET/PATCH/DELETE | `/public/appointments/manage/:token` (+ `/ics`)  | zarządzanie przez link z maila (VIN, kierowca, przełożenie, anulowanie, .ics) | token (30 żądań/min) | ✅ E3  |
| GET/POST/PATCH   | `/admin/users[/:id]`                             | konta: lista, nowe (hasło tymczasowe), edycja                                 | ADMIN                | ✅ E3  |
| POST             | `/admin/users/:id/{reset-password,unlock}`       | nowe hasło tymczasowe, zdjęcie blokady                                        | ADMIN                | ✅ E3  |
| GET              | `/admin/yards/:id/impact?from&to`                | aktywne awizacje kolidujące z planowaną blokadą                               | ADMIN                | ✅ E3  |
| GET/POST/PATCH   | `/admin/carriers[/:id]`                          | firmy przewozowe: umowa, OCP, status + ocena rezerwacji                       | ADMIN                | ✅ E4  |
| GET              | `/admin/audit-log` · `/admin/audit-log/actions`  | log audytu (filtry, prefiks akcji `auth.*`)                                   | ADMIN                | ✅ E4  |
| GET              | `/carrier/company`                               | moja firma: umowa, OCP, ostrzeżenia                                           | CARRIER              | ✅ E4  |
| GET/POST         | `/carrier/appointments`                          | moje awizacje / nowa (auto-potwierdzenie albo 409)                            | CARRIER              | ✅ E4  |
| GET/PATCH        | `/carrier/appointments/:id`                      | szczegóły / zmiana (tylko własne – IDOR → 404)                                | CARRIER              | ✅ E4  |
| POST             | `/carrier/appointments/:id/cancel`               | anulowanie do terminu zmian                                                   | CARRIER              | ✅ E4  |
| GET/POST/PUT/DEL | `/carrier/{drivers,trucks}[/:id]`                | zapisani kierowcy i lawety                                                    | CARRIER              | ✅ E4  |
| POST             | `/appointments/:id/remove-vehicle`               | laweta nie zabrała auta (VIN, powód)                                          | GATE, DISPATCHER     | ✅ E4  |
| GET              | `/appointments/export.csv`                       | eksport CSV (filtry listy, `;`, BOM)                                          | DISPATCHER           | ✅ E4  |
| GET              | `/public/events` · `/staff/events`               | SSE (ADR 0013)                                                                | publiczny / personel | ✅ E4  |
| GET              | `/stats/*`                                       | statystyki                                                                    | ADMIN                | E5     |
