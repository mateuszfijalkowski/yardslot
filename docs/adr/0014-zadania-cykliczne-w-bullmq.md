# ADR 0014: Zadania cykliczne w BullMQ (przypomnienia, no-show, RODO, OCP)

- Status: zaakceptowana; anonimizacja obejmuje dane osobowe wszystkich awizacji (`anonymize-personal-data`, `personalDataRetentionDays`) – ADR 0015
- Data: 2026-11-22

## Kontekst

E4 wymaga zadań wykonywanych w tle według czasu:

- przypomnienie e-mail 24 h przed przyjazdem: opóźnione zadanie przy potwierdzeniu, przeplanowanie
  lub usunięcie przy zmianie, zabezpieczenie sweeperem;
- automatyczne „nie przyjechał” po `noShowAfterMinutes`;
- anonimizacja danych kontaktowych gości po `guestDataRetentionDays` (RODO);
- ostrzeżenie do adminów o OCP wygasającym w ciągu 14 dni.

Przy wielu instancjach API zadanie nie może wykonać się wielokrotnie.

## Decyzja

- **Bez osobnej biblioteki cron:** harmonogramy BullMQ (`upsertJobScheduler`) w kolejce
  `maintenance`. `no-show-sweep` co 5 min, `reminder-sweep` co 15 min, `anonymize-guests`
  codziennie o 03:00, `ocp-warnings` codziennie o 07:00 (strefa Europe/Warsaw). `upsert` sprawia, że
  wiele instancji rejestruje ten sam harmonogram bez duplikatów, a BullMQ wydaje każde wystąpienie
  jednemu workerowi.
- **Kadencja** to parametr techniczny w kodzie. **Progi biznesowe** (`noShowAfterMinutes`,
  `guestDataRetentionDays`, `lateToleranceMinutes`) to reguły placu w bazie, edytowane przez admina.
- **Logika w `MaintenanceService`**, a worker tylko ją wywołuje. Każde zadanie da się uruchomić
  i przetestować bezpośrednio (zegar wstrzykiwany), bez Redisa.
- **Idempotencja:**
  - przypomnienie ma stały `jobId` `reminder-<id>` i znacznik `reminderSentAt`, ustawiany po wysyłce
    i sprawdzany przed nią;
  - no-show przechodzi przez maszynę stanów z warunkiem na status źródłowy;
  - anonimizacja dotyczy tylko rekordów z `anonymizedAt = null`;
  - ostrzeżenie OCP zapisuje `ocpWarningSentFor`, czyli datę polisy, dla której już wysłano mail.
- **Przypomnienia:** `ReminderScheduler` subskrybuje zdarzenia domenowe. Potwierdzenie lub
  przełożenie potwierdzonej awizacji planuje zadanie na `start − 24 h`. Anulowanie, odrzucenie,
  wjazd i przełożenie przez gościa (powrót do weryfikacji) je usuwają. Potwierdzenie na mniej niż
  dobę przed przyjazdem nie tworzy przypomnienia. Sweeper dokłada przypomnienia należne, a zgubione
  (np. po wyczyszczeniu Redisa), z opcją „nie zastępuj istniejącego zadania”.
- **Anonimizacja** zachowuje dane potrzebne do statystyk (termin, typ, liczba aut, status), usuwa
  osobę, e-mail, kierowcę, notatkę i tokeny linku. Link prowadzi wtedy do 410. Do audytu trafia tylko
  liczba rekordów.

## Konsekwencje

- Harmonogram działa tylko w procesach z `QUEUE_WORKERS_ENABLED=true`. W testach jest wyłączony,
  a zadania są wywoływane bezpośrednio (`maintenance.e2e-spec.ts`).
- Kolejka maili (ADR 0012) i harmonogram dzielą Redis. Jego awaria wstrzymuje maile i zadania, ale
  nie rezerwacje.
