# ADR 0016: Panel statystyk – agregacje SQL, cache w Redisie, własne wykresy zamiast Recharts

- Status: zaakceptowana
- Data: 2026-11-22
- Zmienia: pierwotny plan (Recharts do statystyk)

## Kontekst

Brief (§9.10, §11) wymaga panelu statystyk: awizacje dziennie wg typu, mapa obłożenia (dzień
tygodnia × godzina), punktualność, top przewoźnicy, średnia liczba aut i wyprzedzenie rezerwacji.
Agregacje mają być liczone w SQL (`$queryRaw` z parametrami) z krótkim cache w Redisie. Brief
proponował Recharts. W planie E5 (zaakceptowanym przez Mateusza) zaproponowałem własne
komponenty, bez nowej biblioteki.

## Decyzja

**API – jeden endpoint `GET /stats/summary?from&to`** (DISPATCHER, ADMIN; maks. 366 dni):

- sześć zapytań SQL równolegle, wszystkie z parametrami (bez sklejania tekstu zapytania).
  Dni, dni tygodnia i godziny liczy PostgreSQL w strefie placu (`AT TIME ZONE`);
- „awizacje planowane” = bez odrzuconych i anulowanych. Anulowane i odrzucone pokazują osobne
  kafelki;
- mapa obłożenia liczy każdą godzinę, w której awizacja trwała (`generate_series` po godzinach),
  a nie tylko godzinę startu. Pokazuje faktyczne zajęcie placu;
- wynik w Redisie z TTL `STATS_CACHE_TTL_SECONDS` (domyślnie 60 s), klucz `plac:od:do`. Cache jest
  wspólny dla instancji API. Bez połączenia z Redisem statystyki liczą się przy każdym żądaniu,
  więc awaria cache nie psuje panelu. W testach TTL = 0 (każdy test resetuje bazę).

**Front – własne wykresy w HTML/CSS** (`features/stats/charts.tsx`), według zasad wizualizacji
danych:

- kolory serii jako tokeny palety Sygnał (`--color-chart1/2`, `--color-chart-seq`, statusy
  punktualności), sprawdzone walidatorem palety na tłach kart obu motywów (separacja dla
  daltonistów ΔE ≥ 24, kontrast ≥ 3:1) i dopisane do `pnpm tokens:check`;
- słupki skumulowane (dostawa/odbiór) z legendą, mapa ciepła z jedną barwą mieszaną z tłem karty
  (w ciemnym motywie „mało” też ginie w tle), pasek punktualności z ikoną i etykietą (kolor nigdy
  sam), słupki poziome dla firm i wyprzedzenia;
- podpowiedź po najechaniu na słupek lub komórkę, a pod każdym wykresem „Pokaż dane w tabeli”:
  tabela dla czytnika ekranu, klawiatury i wydruku;
- zakres w adresie (`od`, `do`) i gotowe wybory w jednym wierszu nad wykresami; odświeżanie co
  minutę.

## Rozważone alternatywy

| Wariant                          | Dlaczego nie                                                                                                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recharts 3 (brief)               | Duża zależność (rozpakowany pakiet ok. 8,9 MB, d3) wobec ok. 4,5 kB gzip własnego fragmentu; SVG w stałych pikselach i motywy przez propsy zamiast tokenów CSS |
| Chart.js / ECharts               | Canvas – trudniejsza dostępność (brak elementów w DOM), osobny system motywów                                                                                  |
| Agregacja w Node (Prisma)        | Pobieranie wszystkich awizacji z zakresu do pamięci; strefa czasowa i serie godzin w JS – wolniej i więcej kodu                                                |
| Widok zmaterializowany w bazie   | Wymaga odświeżania (cron) i komplikuje migracje; przy obecnej skali zapytania trwają milisekundy, a cache i tak wygładza obciążenie                            |
| Osobne endpointy na każdy wykres | Sześć żądań i sześć kluczy cache dla jednego ekranu; jeden endpoint = jedno żądanie i spójny stan danych                                                       |

## Konsekwencje

- Wykresy korzystają z design systemu (tokeny, typografia, motywy) bez mapowania na API biblioteki.
  Kosztem jest własny kod (ok. 600 linii TS i 450 linii SCSS, do tego 160 linii testów) i brak
  gotowych typów wykresów na przyszłość.
- Testy:
  - e2e API: wszystkie agregaty na ręcznie ułożonych danych, RBAC, walidacja zakresu, cache
    w Redisie i praca przy niedostępnym Redisie;
  - Vitest: funkcje pomocnicze, render, podpowiedź, tabela;
  - Playwright: 4 urządzenia × 2 motywy, axe i brak poziomego przewijania.
- Gdyby potrzeby wzrosły (np. interaktywne powiększanie, wiele osi czasu), można przejść na
  bibliotekę bez zmiany API – endpoint zwraca gotowe serie.
