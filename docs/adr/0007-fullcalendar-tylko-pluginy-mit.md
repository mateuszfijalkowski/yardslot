# ADR 0007: FullCalendar – wyłącznie darmowe pluginy MIT

- Status: zaakceptowana
- Data: 2026-11-21

## Kontekst

Wymagania: widoki dzień / tydzień / miesiąc / lista, przełączanie, zaznaczanie terminu, przeciąganie
(drag & drop) z walidacją po stronie serwera. Budowa własnego kalendarza od zera to tygodnie pracy
(strefy czasowe, nakładanie się zdarzeń, dostępność klawiaturą).

## Decyzja

**FullCalendar 7** (`@fullcalendar/react`) z pluginami na licencji MIT: `daygrid`, `timegrid`, `list`,
`interaction`. **Nie używamy** pluginów premium (`resource-*`, `timeline`) – wymagają płatnej licencji.
FullCalendar 7 wymaga peer `temporal-polyfill`.

**Aktualizacja (E2a, 21.11.2026) – struktura pakietów v7.** W wersji 7 pluginy nie są już osobnymi
pakietami: importujemy je ze ścieżek `@fullcalendar/react/daygrid`, `/timegrid`, `/list`,
`/interaction`. Pakiety `@fullcalendar/daygrid` itp. kończą się na wersji 6 i nie wolno ich mieszać
z v7. Wygląd zapewnia plugin motywu `@fullcalendar/react/themes/classic` (MIT), a jego paletę
(`--fc-classic-*`) podpinamy pod tokeny Sygnału (`components/calendar/YardCalendar.module.scss`).
Dzięki temu kalendarz przełącza się razem z motywem jasnym i ciemnym. Pasek narzędzi jest własny,
ten sam na telefonie i desktopie (`headerToolbar: false` + `useCalendarController()`). Status zdarzenia
pokazuje kolor tonu, ikona z etykietą i tekst. Podgląd: sekcja „Kalendarz” na `/dev/ui`.

## Alternatywy

- **react-big-calendar** – mniej dopracowany widok listy i responsywność.
- **Własny komponent** – pełna kontrola, ale nierealny koszt przy terminie 0 (18.12).

## Konsekwencje

- Widok „zasobów” (np. równoległe tory lawet) niedostępny – zajętość pokazujemy poziomami
  (`free` / `limited` / `full` / `closed`) i liczbą lawet, co pasuje do modelu „limit lawet jednocześnie”.
- Na telefonie domyślny widok listy/dnia z własnym kompaktowym toolbarem.
