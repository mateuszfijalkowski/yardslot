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

## Alternatywy

- **react-big-calendar** – mniej dopracowany widok listy i responsywność.
- **Własny komponent** – pełna kontrola, ale nierealny koszt przy terminie 0 (18.12).

## Konsekwencje

- Widok „zasobów” (np. równoległe tory lawet) niedostępny – zajętość pokazujemy poziomami
  (`free` / `limited` / `full` / `closed`) i liczbą lawet, co pasuje do modelu „limit lawet jednocześnie”.
- Na telefonie domyślny widok listy/dnia z własnym kompaktowym toolbarem.
