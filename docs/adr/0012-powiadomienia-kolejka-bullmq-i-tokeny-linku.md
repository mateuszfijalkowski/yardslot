# ADR 0012: Powiadomienia – zdarzenia domenowe, kolejka BullMQ i tokeny linku zarządzania

- Status: zaakceptowana; token linku zarządzania (gość) wycofany w ADR 0015 – maile linkują do panelu przewoźnika
- Data: 2026-11-21

## Kontekst

Brief (§11) wymaga maili przez kolejkę BullMQ z ponawianiem i backoffem, jednego szablonu bazowego,
przypomnień 24 h przed przyjazdem oraz linku zarządzania dla gościa (§10: 32 losowe bajty, w bazie
tylko hash, z wygaśnięciem). Wynikają z tego trzy pytania:

1. Jak powiązać logikę awizacji z mailami (i z odświeżaniem na żywo z E4), żeby serwis awizacji
   nie zależał od SMTP ani Redisa?
2. Co trzymać w zadaniu w kolejce?
3. Jak wysłać link zarządzania w mailu, który powstaje później (np. potwierdzenie od dyspozytora),
   skoro w bazie jest tylko hash tokenu?

## Decyzja

**Zdarzenia domenowe.** `AppointmentsService` po zatwierdzeniu transakcji publikuje
`AppointmentChangedEvent` (`created`, `approved`, `rescheduled`, `cancelled`…) w szynie w procesie
(`DomainEvents`, rxjs `Subject`). `NotificationsService` przekazuje zdarzenie do kanałów
`NotificationChannel`. Teraz jest jeden kanał (`EmailChannel`); SMS czy webhook to nowa implementacja
interfejsu, bez zmian w logice awizacji (punkt rozszerzenia). Błąd kanału trafia do logu
i nie cofa rezerwacji.

**Kolejka.** `EmailChannel` zleca zadanie BullMQ `mail`: 6 prób, backoff wykładniczy od 30 s,
usuwanie zakończonych po 24 h. Worker (`MailWorker`) działa w procesie API, gdy
`QUEUE_WORKERS_ENABLED=true`. Przy skalowaniu można uruchomić instancje bez workerów i osobne
z workerami. BullMQ 6 używa domyślnego backendu Redis (ioredis), połączenie z `REDIS_URL`. Producent
ma wyłączoną kolejkę offline, więc niedostępny Redis daje błąd od razu zamiast wiszącej obietnicy.

**Zadanie bez danych osobowych.** W Redisie jest tylko `{ type, template, appointmentId, reason?,
previousStartAt? }`. Worker w chwili wysyłki doczytuje aktualny stan awizacji i:

- pomija mail, jeśli awizacja jest już w innym stanie (np. potwierdzenie po anulowaniu);
- renderuje treść (HTML tabelowy ze stylami inline plus wersja tekstowa, escaping wszystkich wartości);
- dołącza QR (PNG, `cid`) i plik `.ics` (stały `UID`, `SEQUENCE` rośnie przy zmianie terminu
  i anulowaniu).

**Token per mail.** Tokeny linku są w osobnej tabeli `ManageToken` (hash SHA-256, `expiresAt`,
`lastUsedAt`). Każdy mail z linkiem generuje **nowy** token w workerze, tuż przed wysyłką. Token
istnieje jawnie tylko w treści maila: nie trafia do kolejki, logów ani bazy. Wcześniejsze linki dalej
działają. Zmiana terminu przesuwa ważność wszystkich tokenów (7 dni po nowym końcu awizacji).
Token z odpowiedzi rezerwacji (strona potwierdzenia) to po prostu pierwszy rekord.

## Rozważone alternatywy

| Wariant                                             | Dlaczego nie                                                                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Jeden token na awizację, rotowany przy każdym mailu | Link z wcześniejszego maila przestaje działać, co myli gościa                                                                        |
| Token zaszyfrowany w bazie (AES) zamiast hasha      | Narusza wymaganie „w bazie tylko hash”; wyciek bazy i klucza ujawnia działające linki                                                |
| Token w danych zadania BullMQ                       | Sekret w Redisie (także w zadaniach nieudanych, trzymanych 7 dni)                                                                    |
| Wysyłka maila synchronicznie w żądaniu              | Awaria SMTP wydłuża lub psuje rezerwację; brak ponawiania                                                                            |
| `@nestjs/bullmq`                                    | Dodatkowa warstwa i deklarowany peer na Nest 11; własny serwis kolejki i workera to kilkadziesiąt linii, łatwy do podmiany w testach |
| Transactional outbox (zdarzenia w tabeli)           | Gwarancja „co najmniej raz” także przy awarii procesu między commitem a zleceniem; zapisane jako kierunek rozwoju                    |

## Konsekwencje

- Testy API podmieniają `MailQueue` na kolejkę w pamięci i `MailTransport` na transport nagrywający.
  Osobny test sprawdza BullMQ na prawdziwym Redisie: przetworzenie, ponowienie po błędzie
  i usunięcie zaplanowanego zadania.
- Identyfikatory zadań nie mogą zawierać `:` (ograniczenie BullMQ), stąd `reminder-<id>`.
- Okno między commitem a zleceniem zadania: awaria procesu w tej chwili gubi mail. Przypomnienia
  mają dodatkowo sweeper w cronie (E4); dla pozostałych maili docelowo outbox.
- Plik `.ics` celowo nie zawiera linku zarządzania, bo kalendarze bywają współdzielone
  i synchronizowane.
