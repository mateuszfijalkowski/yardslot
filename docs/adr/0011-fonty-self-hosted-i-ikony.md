# ADR 0011: Fonty serwowane z własnego serwera (@fontsource) i zestaw ikon

- Status: zaakceptowana (fonty – 21.11.2026; ikony – wybór Mateusza po porównaniu na /dev/ui, 21.11.2026)
- Data: 2026-11-21

## Kontekst

Kierunek „Sygnał” (wybrany 21.11.2026) używa krojów Barlow (interfejs), Barlow Condensed
(nagłówki, godziny) i JetBrains Mono (rejestracje, VIN, numery). Aplikacja potrzebuje też ok. 50 ikon:
widoki kalendarza, statusy awizacji, poziomy zajętości, akcje i nawigacja. Ikona nigdy nie jest
jedynym nośnikiem znaczenia, zawsze towarzyszy jej tekst (WCAG 1.4.1).

## Decyzja – fonty

- **`@fontsource/*` (OFL)**, czyli pliki WOFF2 dołączane do buildu i serwowane z tego samego originu:
  - brak zapytań do Google Fonts, więc adres IP użytkownika nie trafia do Google (RODO;
    w orzecznictwie UE dynamiczne Google Fonts uznawano za naruszenie),
  - działa offline i za restrykcyjnym CSP (`font-src 'self'`),
  - wersje przypięte w lockfile, bez zmian „pod spodem”.
- Tylko podzbiory **latin + latin-ext**. Polskie znaki są w latin-ext, a `unicode-range` sprawia, że
  przeglądarka pobiera ten plik dopiero wtedy, gdy na stronie pojawi się np. „ą”. Grubości: Barlow
  400–700, Barlow Condensed 600–700, JetBrains Mono 400 i 600 (`apps/web/src/styles/fonts.ts`).

## Decyzja – ikony: **lucide-react** (zestaw A)

Na stronie `/dev/ui` są dwa kompletne zestawy o tej samej liście nazw (`components/icons/names.ts`).
Przełącznik zmienia ikony na całej stronie, a sekcja „Ikony” pokazuje każdą parę obok siebie:

| Zestaw                      | Charakter                                                                                                                                                                                               | Zalety                                                                                      | Wady                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| **A: `lucide-react`** (ISC) | uniwersalny, zaokrąglone zakończenia                                                                                                                                                                    | > 1500 ikon „na zapas”, utrzymywany, tree-shaking                                           | styl ogólny – wygląda jak wiele innych aplikacji            |
| **B: własny „Sygnał”**      | geometryczny, kreska 2 px, kwadratowe zakończenia, ostre narożniki; komunikaty w kształtach znaków drogowych (info = kwadrat, ostrzeżenie = trójkąt, błąd = ośmiokąt „STOP”, zakaz = koło z ukośnikiem) | spójny z kierunkiem, rozpoznawalny, 0 zależności, projekt własny | każdą nową ikonę trzeba narysować; mniej dopracowane detale |

**Wybrano A (lucide-react).** Uzasadnienie Mateusza: zaokrąglone zakończenia są lepiej dopracowane
i czytelniejsze niż własne, choć oba zestawy są zbliżone. Własny zestaw usunięto z kodu; zostaje
w historii repozytorium (commit `18e4793`) jako rozważona alternatywa
(dwie propozycje → porównanie w kontekście → decyzja).
Komponent `Icon` i lista nazw (`names.ts`) się nie zmieniły – widoki nie zależą od zestawu.

## Konsekwencje

- Build zawiera pliki fontów (~16 plików WOFF2 + fallback WOFF). Pobierane są tylko potrzebne.
- Nowe ikony: dopisać nazwę w `names.ts` i odpowiednik z lucide w `lucide-set.tsx` (kompletność wymusza typ `Record<IconName, …>`).
