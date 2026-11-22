# ADR 0013: Odświeżanie na żywo – Server-Sent Events i Redis pub/sub

- Status: zaakceptowana; kanał dostępności za logowaniem (`/availability/events`) – ADR 0015
- Data: 2026-11-22

## Kontekst

Brief (§11) wymaga odświeżania na żywo przez SSE z dwoma kanałami: publicznym (tylko „zmieniła się
dostępność dnia X”) i personelu (zdarzenia awizacji, po uwierzytelnieniu ciasteczkiem). Potrzebny
jest heartbeat i ponowne łączenie po stronie klienta. Formularz rezerwacji ma ostrzec, gdy wybrany
termin zajęto w trakcie wypełniania. Architektura zakłada wiele instancji API (bezstanowe API,
skalowalność W16), a zdarzenie powstaje w jednej instancji, podczas gdy klient może być podłączony
do innej.

## Decyzja

- **SSE zamiast WebSocketów:** komunikacja jest jednokierunkowa (serwer → przeglądarka), działa po
  zwykłym HTTP (ciasteczka sesji, proxy nginx), a przeglądarka sama wznawia połączenie (`EventSource`).
  NestJS ma wbudowane `@Sse()`.
- **Kanały:**
  - `GET /public/events`: zdarzenie `availability.changed` z polami `yardId` i `date`
    (`date: null` oznacza wszystkie dni);
  - `GET /staff/events`: zdarzenie `appointment.changed` z polami `appointmentId`, `change`,
    `status` i `dates` (role DISPATCHER/GATE/ADMIN).

  Przy połączeniu serwer wysyła `ready`, a co 25 s `ping`, żeby proxy i przeglądarki nie zamykały
  cichego połączenia.

- **Bez danych osobowych w wiadomościach:** klient dostaje tylko informację, co się zmieniło,
  i odświeża dane przez REST, gdzie obowiązuje zwykła kontrola uprawnień.
- **Źródło:** zdarzenia domenowe (ADR 0012) i zmiany konfiguracji placu (blokady z listą dni;
  godziny i reguły jako „wszystkie dni”).
- **Wiele instancji:** każda instancja publikuje wiadomość do kanału Redis `yardslot:live` i każda
  subskrybuje ten kanał, przekazując wiadomości swoim połączeniom SSE. Gdy Redis jest niedostępny,
  publikacja dostarcza wiadomość lokalnie: działa wtedy przynajmniej w jednej instancji.
- **Klient** (`useLiveUpdates`): kanał publiczny unieważnia zapytania dostępności i list godzin
  danego dnia, kanał personelu – zapytania awizacji (TanStack Query). Unieważnienia z serii zdarzeń
  są grupowane (250 ms). Gdy serwer zamknie połączenie (np. 401 po wygaśnięciu access tokenu),
  klient odświeża sesję i łączy się ponownie z rosnącym odstępem. W nagłówku personelu widać stan:
  na żywo, łączenie albo brak połączenia, a przy braku połączenia także pasek ostrzegawczy.

## Rozważone alternatywy

| Wariant                        | Dlaczego nie                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------ |
| WebSocket (socket.io)          | Dwukierunkowość niepotrzebna; osobny protokół (proxy, uwierzytelnianie), dodatkowa biblioteka          |
| Odpytywanie co N sekund        | Opóźnienie i obciążenie API proporcjonalne do liczby otwartych kart; zostaje jako zapas w formularzu   |
| Dane awizacji w wiadomości SSE | Wymagałoby filtrowania uprawnień per połączenie; ryzyko wycieku danych osobowych przez kanał publiczny |
| Postgres `LISTEN/NOTIFY`       | Działa, ale Redis i tak jest w architekturze (kolejki); pub/sub w Redisie jest prostszy w obsłudze     |

## Konsekwencje

- Test e2e łączy się prawdziwym klientem HTTP z oboma kanałami i sprawdza zdarzenia po rezerwacji,
  przy dodaniu blokady i bez logowania (401).
- nginx w profilu `full` ma wyłączone buforowanie i długi timeout dla `/api/` (`apps/web/nginx.conf`).
- Sesja może wygasnąć w trakcie połączenia. Przeglądarka nie widzi kodu 401 w `EventSource`, więc
  klient po zamknięciu kanału zawsze próbuje odświeżyć sesję przed ponownym połączeniem.
