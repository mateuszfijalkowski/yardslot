# ADR 0010: Współbieżność rezerwacji – transakcja z blokadą doradczą na (plac, dzień)

- Status: zaakceptowana
- Data: 2026-11-21

## Kontekst

Limit placu (`maxConcurrentTrucks`) dotyczy **nakładających się przedziałów czasu**, a nie jednego
wiersza. Wzorzec „sprawdź dostępność → zapisz” bez synchronizacji ma klasyczny wyścig:
dwa żądania czytają ten sam stan („jest 1 wolne miejsce”) i oba zapisują. Brief (§3) wymaga
sprawdzenia i zapisu w jednej transakcji z `pg_advisory_xact_lock(hash(yardId, data))` i testu e2e
z równoległymi żądaniami.

Rozważone alternatywy:

| Wariant                                       | Dlaczego nie                                                                                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ograniczenie `EXCLUDE USING gist` (tstzrange) | Wyraża „żadne dwa się nie nakładają” (limit = 1), a nie „najwyżej N naraz”                                                                              |
| Izolacja `SERIALIZABLE`                       | Działa, ale konflikty kończą się błędem serializacji i trzeba ponawiać transakcje. Blokuje też niepowiązane zapisy z tej samej tabeli (predicate locks) |
| `SELECT … FOR UPDATE` na awizacjach dnia      | Nie blokuje „pustki”: gdy w dniu nie ma jeszcze awizacji, nie ma czego zablokować                                                                       |
| Licznik slotów w osobnej tabeli               | Zakłada stałą siatkę i stały czas obsługi; u nas czas zależy od liczby aut, a reguły zmienia admin                                                      |

## Decyzja

- Rezerwacja i przełożenie wykonują w **jednej transakcji** (`READ COMMITTED`) kolejno:
  1. `pg_advisory_xact_lock(hashtextextended('<yardId>:<YYYY-MM-DD>', 0))`, czyli blokadę na dzień
     lokalny placu,
  2. odczyt reguł, blokad i aktywnych awizacji tego dnia i ocenę startu w czystym silniku dostępności
     (ADR: `availability-engine.ts`),
  3. zapis awizacji, zdarzenia historii i numeru referencyjnego.
- W `READ COMMITTED` każde zapytanie widzi dane zatwierdzone przed jego startem. Odczyt po
  uzyskaniu blokady widzi więc wszystkie wcześniejsze rezerwacje dnia. Blokada zwalnia się
  automatycznie przy `COMMIT` lub `ROLLBACK`.
- Granulacja **dzień** wystarcza, bo plac nie pracuje przez północ (decyzja z E1), więc awizacja
  zawsze mieści się w jednym dniu. Rezerwacje różnych dni nie czekają na siebie.
- **Przełożenie na inny dzień** blokuje oba dni w posortowanej kolejności, żeby uniknąć zakleszczenia.
- **Numer referencyjny** pochodzi z licznika rocznego w bazie (`INSERT … ON CONFLICT DO UPDATE …
RETURNING`): atomowo, bez duplikatów i bez dziur przy wycofaniu transakcji z konfliktem.
- **Zmiany statusu** (approve, check-in…) nie zmieniają zajętości, więc nie biorą blokady dnia.
  Używają warunkowego `UPDATE … WHERE status = <oczekiwany>`: z dwóch równoległych akcji wygrywa jedna,
  druga dostaje 409.
- Transakcja rezerwacji ma wydłużone `maxWait` i `timeout`, bo przy wielu równoległych żądaniach
  czekają one w kolejce na blokadę.

## Konsekwencje

- Test `apps/api/test/appointments.e2e-spec.ts` (sekcja „Współbieżność”): 20 równoległych rezerwacji
  tego samego terminu przy limicie 2 kończy się dokładnie 2 × 201 i 18 × 409. Drugi test sprawdza, że
  szczyt nakładających się przedziałów nie przekracza limitu.
- **Kontrola testu:** po tymczasowym wyłączeniu blokady przyjęto 11 rezerwacji zamiast 2, a szczyt
  wyniósł 7. Test naprawdę wykrywa wyścig.
- Przepustowość rezerwacji jednego dnia jest sekwencyjna (krótka transakcja, kilka–kilkanaście ms).
  Przy skali placu, czyli kilkudziesięciu rezerwacjach dziennie, to bez znaczenia. Wynik zmierzy test
  obciążeniowy w E5.
- Blokada doradcza działa w obrębie jednej bazy PostgreSQL, więc wiele instancji API jest bezpiecznych.
