# Kierunki wizualne – propozycje (E0B)

> **Decyzja (21.11.2026): wybrany kierunek „Sygnał”** (sekcja 1). Na starcie E2 tokeny trafią do
> `apps/web/src/styles/_tokens.scss`, a strona `/dev/ui` pokaże design system w tym kierunku.
> Pozostałe kierunki zostają w dokumencie jako zapis procesu projektowego.
> **Od E2a źródłem kolorów aplikacji jest `apps/web/src/styles/tokens/sygnal.json`** (rozszerzony o
> tony `info`, `borderSubtle`, `primaryStrong`, `onDanger`; `pnpm tokens:check` w CI). Plik
> `kierunki.tokens.json` to zamrożony stan propozycji z E0B.

- **Podgląd interaktywny** (jasny i ciemny motyw obok siebie, te same elementy domeny):
  [docs/design/podglad-kierunkow.html](podglad-kierunkow.html) – opublikowany jako prywatny artefakt.
- **Źródło tokenów:** [kierunki.tokens.json](kierunki.tokens.json) (jeden plik dla podglądu i weryfikacji).
- **Weryfikacja kontrastu:** `node scripts/check-contrast.mjs` (kod wyjścia 1 przy błędzie),
  `--md` generuje tabele poniżej. Wynik: **120/120 par spełnia WCAG 2.2 AA** w obu motywach.

## Kontekst projektowy

Aplikacja logistyczna. Ochrona używa jej na tablecie i telefonie przy bramie, na zewnątrz, często w
rękawiczkach, więc potrzebne są duże cele dotyku (≥ 44 px, przy bramie 52–56 px), wysoki kontrast
także w słońcu oraz status sygnalizowany kolorem **i** ikoną/etykietą. Dyspozytor pracuje przy biurku
na gęstych tabelach i kalendarzu. Rejestracje, VIN-y i numery referencyjne zapisujemy krojem
monospace, żeby znaki dało się łatwo rozróżnić.

Poziomy zajętości (`OccupancyLevel`) mają w każdym kierunku spójne kodowanie:

| Poziom                   | Ikona          | Etykieta    | Kolor       |
| ------------------------ | -------------- | ----------- | ----------- |
| `free`                   | ✓ (ptaszek)    | Wolne       | zielony     |
| `limited` (≥ 70% limitu) | ◐ (pół koła)   | Ograniczone | bursztynowy |
| `full`                   | ● (pełne koło) | Pełne       | czerwony    |
| `closed`                 | ✕              | Zamknięte   | szary       |

## 1. Sygnał

**Oznakowanie drogowe i kamizelka odblaskowa: żółć ostrzegawcza na asfalcie.**

- Charakter: mocny, przemysłowy, natychmiast czytelny na zewnątrz; nagłówki wąskie i wersalikowe jak tablice drogowe.
- Typografia: **Barlow** (interfejs), **Barlow Condensed** (nagłówki, godziny), **JetBrains Mono** (rejestracje, VIN).
- Kształt: promień 4 px, cele dotyku 52 px.
- Kolor główny `#FFC20E` (żółć sygnałowa) zawsze z ciemnym tekstem (`#1B1C1E`, 10,5:1); fokus niebieski `#0057B8`, odróżnialny od żółtego.
- \+ najbardziej charakterystyczny i „z placu”; − żółty trzeba dawkować w gęstych tabelach.

## 2. Dyspozytornia

**Spokojne narzędzie do pracy na dużej ilości danych.**

- Charakter: profesjonalny, chłodny, uporządkowany; morski błękit, cyfry tabelaryczne.
- Typografia: **IBM Plex Sans** (interfejs i nagłówki), **IBM Plex Mono** (numery).
- Kształt: promień 8 px, cele dotyku 44 px (na bramie 56 px).
- Kolor główny `#0B5C7A` (jasny motyw) / `#4FB3D9` (ciemny); fokus pomarańczowy, odróżnialny od niebieskiego.
- \+ najlepszy dla panelu dyspozytora i statystyk; − najmniej wyrazisty, przy bramie potrzebny „tryb terenowy”.

## 3. Brama

**Maksymalna czytelność w słońcu i w rękawiczkach.**

- Charakter: surowy, kontrastowy, bez ozdobników; czerń i biel z sygnałowym pomarańczem, ramki 2 px.
- Typografia: **Atkinson Hyperlegible Next / Mono**. Kroje Braille Institute dla osób słabowidzących, z wyraźnie rozróżnialnymi 0/O i 1/l/I.
- Kształt: promień 2 px, cele dotyku 56 px.
- Kolor główny `#E85D04` z czarnym tekstem (6,0:1); w ciemnym motywie czyste `#000000` (OLED, słońce).
- \+ najwyższy kontrast i największe cele dotyku; − surowy w panelach desktopowych.

## Rekomendacja

**Sygnał** jako główny kierunek: najlepiej oddaje świat placu i lawet, jest czytelny w słońcu i daje
aplikacji rozpoznawalny charakter. W panelu dyspozytora
żółty pojawia się tylko w akcjach głównych, a tabele zostają neutralne.

Możliwe połączenia: paleta Sygnału + krój Atkinson Hyperlegible z kierunku Brama (lepsza czytelność
cyfr i VIN), albo Dyspozytornia + „tryb terenowy” na widoku bramy.

## Tokeny (wspólna struktura dla każdego kierunku)

| Token                                       | Rola                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| `bg`, `surface`, `surface2`                 | tło strony, karty, tło drugiego planu                                          |
| `border`                                    | obramowanie pól formularzy (≥ 3:1)                                             |
| `text`, `muted`                             | tekst główny i pomocniczy (≥ 4,5:1)                                            |
| `primary`, `onPrimary`                      | przycisk główny i tekst na nim                                                 |
| `link`, `focus`                             | linki, pierścień focusu (≥ 3:1)                                                |
| `{free,limited,full,closed}{Bg,Text,Solid}` | tło etykiety, tekst etykiety (≥ 4,5:1), wypełnienie/ikona w kalendarzu (≥ 3:1) |

Pełne wartości: [kierunki.tokens.json](kierunki.tokens.json). Fonty przy wdrożeniu będą self-hostowane
(bez zależności od Google Fonts w produkcji), decyzja w ADR po wyborze kierunku.

## Kontrast WCAG 2.2 – wyniki

#### Sygnał

| Para                            | Jasny | Ciemny | Próg  |
| ------------------------------- | ----- | ------ | ----- |
| tekst / tło                     | 15.36 | 16.57  | 4.5:1 |
| tekst / karta                   | 17.05 | 15.02  | 4.5:1 |
| tekst / tło drugiego planu      | 13.78 | 12.98  | 4.5:1 |
| tekst pomocniczy / tło          | 6.60  | 9.07   | 4.5:1 |
| tekst pomocniczy / karta        | 7.33  | 8.22   | 4.5:1 |
| tekst na przycisku głównym      | 10.54 | 11.49  | 4.5:1 |
| link / tło                      | 6.97  | 13.00  | 4.5:1 |
| link / karta                    | 7.74  | 11.78  | 4.5:1 |
| etykieta „wolne”                | 7.76  | 9.55   | 4.5:1 |
| etykieta „ograniczone”          | 7.97  | 9.70   | 4.5:1 |
| etykieta „pełne”                | 7.64  | 9.41   | 4.5:1 |
| etykieta „zamknięte”            | 9.00  | 8.64   | 4.5:1 |
| obramowanie pola / karta        | 4.01  | 3.82   | 3:1   |
| obramowanie pola / tło          | 3.61  | 4.21   | 3:1   |
| pierścień focusu / tło          | 6.19  | 8.51   | 3:1   |
| pierścień focusu / karta        | 6.87  | 7.71   | 3:1   |
| wypełnienie/ikona „wolne”       | 5.06  | 7.04   | 3:1   |
| wypełnienie/ikona „ograniczone” | 4.73  | 7.84   | 3:1   |
| wypełnienie/ikona „pełne”       | 5.83  | 4.89   | 3:1   |
| wypełnienie/ikona „zamknięte”   | 5.30  | 5.22   | 3:1   |

#### Dyspozytornia

| Para                            | Jasny | Ciemny | Próg  |
| ------------------------------- | ----- | ------ | ----- |
| tekst / tło                     | 16.16 | 15.70  | 4.5:1 |
| tekst / karta                   | 17.35 | 14.06  | 4.5:1 |
| tekst / tło drugiego planu      | 14.89 | 12.26  | 4.5:1 |
| tekst pomocniczy / tło          | 6.78  | 8.90   | 4.5:1 |
| tekst pomocniczy / karta        | 7.27  | 7.97   | 4.5:1 |
| tekst na przycisku głównym      | 7.43  | 7.02   | 4.5:1 |
| link / tło                      | 6.92  | 10.12  | 4.5:1 |
| link / karta                    | 7.43  | 9.06   | 4.5:1 |
| etykieta „wolne”                | 8.11  | 9.16   | 4.5:1 |
| etykieta „ograniczone”          | 8.04  | 9.68   | 4.5:1 |
| etykieta „pełne”                | 7.45  | 9.18   | 4.5:1 |
| etykieta „zamknięte”            | 8.49  | 8.40   | 4.5:1 |
| obramowanie pola / karta        | 3.75  | 3.39   | 3:1   |
| obramowanie pola / tło          | 3.49  | 3.78   | 3:1   |
| pierścień focusu / tło          | 4.68  | 10.87  | 3:1   |
| pierścień focusu / karta        | 5.02  | 9.74   | 3:1   |
| wypełnienie/ikona „wolne”       | 4.82  | 6.15   | 3:1   |
| wypełnienie/ikona „ograniczone” | 4.48  | 7.31   | 3:1   |
| wypełnienie/ikona „pełne”       | 5.47  | 4.91   | 3:1   |
| wypełnienie/ikona „zamknięte”   | 4.83  | 5.12   | 3:1   |

#### Brama

| Para                            | Jasny | Ciemny | Próg  |
| ------------------------------- | ----- | ------ | ----- |
| tekst / tło                     | 21.00 | 21.00  | 4.5:1 |
| tekst / karta                   | 21.00 | 18.88  | 4.5:1 |
| tekst / tło drugiego planu      | 18.26 | 16.67  | 4.5:1 |
| tekst pomocniczy / tło          | 12.63 | 13.62  | 4.5:1 |
| tekst pomocniczy / karta        | 12.63 | 12.24  | 4.5:1 |
| tekst na przycisku głównym      | 6.00  | 8.05   | 4.5:1 |
| link / tło                      | 6.68  | 10.65  | 4.5:1 |
| link / karta                    | 6.68  | 9.57   | 4.5:1 |
| etykieta „wolne”                | 10.71 | 9.94   | 4.5:1 |
| etykieta „ograniczone”          | 9.48  | 9.62   | 4.5:1 |
| etykieta „pełne”                | 8.35  | 8.21   | 4.5:1 |
| etykieta „zamknięte”            | 12.49 | 10.72  | 4.5:1 |
| obramowanie pola / karta        | 8.86  | 10.05  | 3:1   |
| obramowanie pola / tło          | 8.86  | 11.18  | 3:1   |
| pierścień focusu / tło          | 6.28  | 9.71   | 3:1   |
| pierścień focusu / karta        | 6.28  | 8.74   | 3:1   |
| wypełnienie/ikona „wolne”       | 4.81  | 8.27   | 3:1   |
| wypełnienie/ikona „ograniczone” | 4.49  | 10.31  | 3:1   |
| wypełnienie/ikona „pełne”       | 5.21  | 6.13   | 3:1   |
| wypełnienie/ikona „zamknięte”   | 6.69  | 7.05   | 3:1   |
