# Bezpieczeństwo – mapowanie na OWASP Top 10 (2021) i ASVS L1

> Kolumna „Stan” aktualizowana po każdym etapie.
> Legenda: ✅ wdrożone · 🟡 częściowo · ⏳ zaplanowane (etap).

## OWASP Top 10

| Kategoria                                        | Zagrożenie w YardSlot                                                                      | Zabezpieczenie                                                                                                                                                                 | Stan                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| **A01 Broken Access Control**                    | przewoźnik podgląda/edytuje cudze awizacje (IDOR); gość z linkiem zarządza inną rezerwacją | RBAC przez guardy i `@Roles()`; sprawdzanie własności zasobu w serwisie (nie tylko w UI); testy IDOR; token linku gościa (32 losowe bajty, w bazie tylko hash, wygasa)         | ⏳ E1/E3                              |
|                                                  | dostęp do API z obcej domeny                                                               | CORS tylko dla originu front-endu (`WEB_ORIGIN`), test e2e                                                                                                                     | ✅ E0B                                |
| **A02 Cryptographic Failures**                   | wyciek haseł, tokenów                                                                      | hasła **argon2id**; refresh tokeny i token linku jako hash; ciasteczka `Secure` w prod; TLS na proxy                                                                           | ⏳ E1                                 |
| **A03 Injection**                                | SQL injection w filtrach/statystykach                                                      | Prisma (zapytania parametryzowane); `$queryRaw` tylko z parametrami (tagged template); walidacja zod wszystkich wejść                                                          | 🟡 walidacja ✅ E0B, SQL ⏳ E1        |
| **A04 Insecure Design**                          | przekroczenie limitu lawet przy równoległych rezerwacjach; spam formularza                 | transakcja + `pg_advisory_xact_lock(yardId, data)` + test e2e równoległych żądań; rate limit + honeypot                                                                        | ⏳ E1                                 |
| **A05 Security Misconfiguration**                | domyślne hasła, otwarte porty, nagłówki                                                    | konfiguracja z env walidowana przy starcie (fail fast); porty Dockera tylko na `127.0.0.1`; kontenery bez roota (`USER node`, nginx-unprivileged); `server_tokens off`; Helmet | 🟡 ✅ E0B (env, Docker), Helmet ⏳ E1 |
| **A06 Vulnerable Components**                    | podatne zależności                                                                         | przypięte wersje (`--save-exact`, lockfile), pnpm 12 blokuje skrypty instalacyjne zależności (`allowBuilds`), weryfikacja polityk łańcucha dostaw lockfile; `pnpm audit` w CI  | 🟡 ✅ E0B, audit ⏳ E5                |
| **A07 Identification & Authentication Failures** | brute force, przejęcie sesji                                                               | blokada konta po N próbach, rate limit logowania, polityka haseł, rotacja refresh tokenów z wykrywaniem ponownego użycia, unieważnianie przy wylogowaniu                       | ⏳ E1                                 |
| **A08 Software & Data Integrity Failures**       | podmiana zależności, CSRF                                                                  | `--frozen-lockfile` w CI i Dockerze; ochrona CSRF (double-submit token / nagłówek + `SameSite=Lax`)                                                                            | 🟡 ✅ lockfile, CSRF ⏳ E1            |
| **A09 Logging & Monitoring Failures**            | brak śladu działań personelu                                                               | log audytowy (logowania, akcje admina/dyspozytora, zmiany konfiguracji); logi strukturalne pino **bez danych osobowych**                                                       | ⏳ E1/E4                              |
| **A10 SSRF**                                     | – (API nie pobiera zasobów z adresów podanych przez użytkownika)                           | brak funkcji pobierania URL; w razie dodania – allowlista                                                                                                                      | n/d                                   |

## Dane osobowe (RODO)

| Wymaganie                   | Realizacja                                                                                     | Stan  |
| --------------------------- | ---------------------------------------------------------------------------------------------- | ----- |
| minimalizacja               | publiczne endpointy dostępności zwracają tylko poziomy zajętości, bez danych innych rezerwacji | ⏳ E1 |
| ograniczenie przechowywania | cron anonimizujący dane kontaktowe gości po X dniach (konfigurowalne)                          | ⏳ E4 |
| logi                        | brak danych osobowych w logach aplikacji                                                       | ⏳ E1 |
| dane w projekcie            | wyłącznie fikcyjne (Faker `pl`, domeny `example.com` / `.test`)                                | ✅    |

## Do zrobienia w kolejnych etapach

- [ ] Helmet + limity rozmiaru body (E1)
- [ ] Jednolity filtr błędów (bez stack trace w odpowiedziach produkcyjnych) (E1)
- [ ] Testy bezpieczeństwa: IDOR, CSRF, ponowne użycie refresh tokenu, rate limit (E1/E5)
- [ ] `pnpm audit` w CI (E5)
