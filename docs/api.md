# API – przegląd

- Dokumentacja interaktywna (Swagger UI): **http://localhost:3000/api/docs** (dev),
  JSON OpenAPI: `/api/docs-json`.
- Prefiks endpointów biznesowych: **`/api/v1`**. Endpoint stanu bez wersji: `/api/health`.
- Format: JSON. Uwierzytelnianie: ciasteczka httpOnly (access + refresh) – od E1.

## Konwencje

| Element                           | Zasada                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------ |
| Walidacja                         | schematy zod z `@yardslot/shared` (te same co w formularzach front-endu)                         |
| Błąd walidacji                    | **422** `{ statusCode, code: "VALIDATION_FAILED", message, details: [{ path, code, message }] }` |
| Konflikt terminu                  | **409** + propozycje najbliższych wolnych terminów (E1)                                          |
| Brak uwierzytelnienia / uprawnień | 401 / 403                                                                                        |
| Paginacja                         | `?page=&pageSize=` → `{ items, page, pageSize, total }` (E1)                                     |
| Odpowiedzi                        | serializowane przez schemat zod – pola spoza schematu są wycinane                                |
| Komunikaty                        | `message` po polsku (UI), `code` stały, po angielsku (do obsługi w kodzie)                       |

## Endpointy

Stan na E0B.

| Metoda           | Ścieżka                                                                       | Opis                                         | Dostęp               | Etap   |
| ---------------- | ----------------------------------------------------------------------------- | -------------------------------------------- | -------------------- | ------ |
| GET              | `/api/health`                                                                 | stan aplikacji (status, uptime, wersja)      | publiczny            | ✅ E0B |
| GET              | `/api/v1/public/yard`                                                         | dane placu (godziny, typy)                   | publiczny            | E1     |
| GET              | `/api/v1/public/availability?from&to`                                         | poziomy zajętości dni (bez danych osobowych) | publiczny            | E1     |
| GET              | `/api/v1/public/availability/slots?date&type&vehicleCount`                    | możliwe godziny startu                       | publiczny            | E1     |
| POST             | `/api/v1/public/appointments`                                                 | rezerwacja gościa (rate limit, honeypot)     | publiczny            | E1     |
| GET/PATCH/DELETE | `/api/v1/public/appointments/manage/:token`                                   | zarządzanie linkiem z maila                  | token                | E3     |
| POST             | `/api/v1/auth/login` · `/refresh` · `/logout`                                 | sesja w ciasteczkach                         | –                    | E1     |
| GET              | `/api/v1/appointments`                                                        | lista z filtrami, sortowaniem, paginacją     | DISPATCHER, ADMIN    | E1     |
| POST             | `/api/v1/appointments/:id/{approve,reject,cancel,check-in,check-out,no-show}` | przejścia stanów                             | personel             | E1/E4  |
| GET              | `/api/v1/public/events` · `/api/v1/staff/events`                              | SSE                                          | publiczny / personel | E4     |
