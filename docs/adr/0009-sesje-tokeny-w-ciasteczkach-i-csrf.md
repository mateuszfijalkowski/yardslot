# ADR 0009: Sesje z access i refresh tokenem w ciasteczkach httpOnly, rotacja i CSRF powiązany z sesją

- Status: zaakceptowana
- Data: 2026-11-21

## Kontekst

Brief (§10) wymaga: haseł argon2id, blokady konta po N nieudanych próbach i limitu prób logowania,
access i refresh tokenu w ciasteczkach httpOnly (`SameSite=Lax`, `Secure` w produkcji), rotacji
refresh tokenów zapisanych jako hash, unieważniania przy wylogowaniu i przy wykryciu ponownego użycia,
ochrony CSRF i RBAC przez guardy z `@Roles()`.

Do rozstrzygnięcia zostały szczegóły: jak rozpoznać ponowne użycie tokenu, co z wyścigiem dwóch kart,
czy access token weryfikować tylko kryptograficznie, czy także w bazie, i jaki wariant CSRF wybrać.

## Decyzja

1. **Hasła:** argon2id (`@node-rs/argon2`: gotowe binaria N-API, także dla Alpine/musl, bez skryptów
   instalacyjnych) z parametrami minimalnymi OWASP: m = 19 MiB, t = 2, p = 1. Polityka haseł wg ASVS:
   min. 12, maks. 128 znaków, bez reguł złożoności, hasło nie może zawierać części lokalnej e-maila.
   Nieznany e-mail weryfikujemy na hashu-atrapie, więc czas odpowiedzi nie zdradza istnienia konta.
2. **Blokada konta:** po `AUTH_MAX_FAILED_LOGINS` (5) błędnych hasłach konto jest zablokowane na
   `AUTH_LOCKOUT_MINUTES` (15). Dodatkowo `@nestjs/throttler`: 10 prób logowania na minutę z jednego IP.
   Za proxy (nginx) `TRUST_PROXY=1`, żeby limit widział prawdziwy adres klienta.
3. **Sesja = rodzina refresh tokenów** (tabela `Session`). Refresh token ma postać
   `<sessionId>.<sekret 256 bit>`, a w bazie zapisujemy tylko SHA-256 bieżącego sekretu. Szybki hash
   wystarcza, bo sekret jest losowy (wysoka entropia), w przeciwieństwie do haseł.
   - Przy odświeżeniu sekret jest rotowany. Warunkowy `UPDATE … WHERE refreshTokenHash = <stary>`
     sprawia, że z dwóch równoległych rotacji wygrywa jedna.
   - **Ponowne użycie:** sekret pasuje do sesji, ale nie do bieżącego hasha. Oznacza to możliwą
     kradzież, więc cała sesja jest unieważniana, a zdarzenie trafia do audytu.
   - **Wyścig kart:** poprzedni sekret użyty w ciągu 15 s od rotacji to nie kradzież. Odpowiadamy
     409 `REFRESH_RACE` bez unieważniania sesji. Przeglądarka ma już nowe ciasteczka, więc front ponawia
     żądanie.
   - Wygaśnięcie: po `REFRESH_TOKEN_TTL_DAYS` (7) dniach bezczynności, licznik przesuwa się przy
     każdym odświeżeniu, ale nie dalej niż `SESSION_MAX_AGE_DAYS` (30) od logowania.
4. **Access token:** JWT HS256 na 15 minut, z jawną listą algorytmów oraz `iss` i `aud`. Ładunek
   zawiera tylko identyfikatory i rolę. **Guard sprawdza też sesję w bazie** (jedno zapytanie po
   kluczu głównym). Dzięki temu wylogowanie, unieważnienie po ponownym użyciu tokenu i dezaktywacja
   konta działają natychmiast, a nie po wygaśnięciu JWT. Koszt to jedno zapytanie na żądanie, akceptowalny
   przy skali projektu. Przy większej skali można przenieść ten odczyt do cache w Redisie.
5. **Ciasteczka:**
   - `ys_at` (ścieżka `/api`),
   - `ys_rt` (tylko `/api/v1/auth`, czyli mniejsza ekspozycja refresh tokenu),
   - `ys_csrf` (czytelne dla JS).

   Wszystkie są `SameSite=Lax`, a `Secure` jest włączone automatycznie przy `NODE_ENV=production`.

6. **CSRF:** żądania zmieniające stan w sesji wymagają nagłówka `X-CSRF-Token` równego
   `HMAC(sekret, sessionId)`. To wariant „signed double submit cookie” z OWASP: token jest związany z
   sesją, więc wstrzyknięte ciasteczko nie pomoże atakującemu. Sesję ustalamy z access tokenu, a na
   `/auth/refresh` i `/auth/logout` z refresh tokenu. Logowanie jest zwolnione z tej kontroli, bo nie ma
   jeszcze sesji. Przed login CSRF chroni `SameSite` oraz to, że API przyjmuje tylko `application/json`,
   którego formularz HTML nie wyśle bez preflightu CORS.
7. **Deny by default:** globalne guardy działają w kolejności throttler → uwierzytelnienie → role →
   CSRF. Każda trasa bez `@Public()` wymaga zalogowania. ADMIN przechodzi każdą kontrolę ról.

## Konsekwencje

- Front nie widzi tokenów, bo są w ciasteczkach httpOnly, więc XSS nie wykradnie sesji. Musi tylko
  przepisywać `ys_csrf` do nagłówka i odświeżać sesję przy `401 SESSION_EXPIRED`.
- Blokada konta zdradza, że konto o danym e-mailu istnieje, ale dopiero po 5 błędnych hasłach.
  Świadomy kompromis na rzecz czytelnego komunikatu dla użytkownika (opisany w `docs/bezpieczenstwo.md`).
- Sekret `JWT_ACCESS_SECRET` (min. 32 znaki) podpisuje JWT i tokeny CSRF (z separacją domen przez
  prefiks). Jego zmiana unieważnia tokeny CSRF, ale nie sesje: wystarczy odświeżenie sesji.
- Testy: `apps/api/test/auth.e2e-spec.ts` (blokada, enumeracja, `alg: none`, rotacja, ponowne użycie,
  wyścig, wylogowanie, zmiana hasła, CSRF, limit prób, nagłówki).
