# ADR 0008: SCSS Modules i własny design system (bez bibliotek UI)

- Status: zaakceptowana
- Data: 2026-11-21

## Kontekst

Aplikacja ma działać na
tablecie i telefonie przy bramie – na zewnątrz, często w rękawiczkach (duże cele dotyku, wysoki kontrast,
tryb jasny i ciemny). Gotowe biblioteki komponentów narzucają wygląd i ukrywają warsztat.

## Decyzja

- **SCSS Modules** (izolacja klas per komponent, `camelCase` w TS) + **własny design system**:
  `styles/_tokens.scss` (kolory, typografia, spacing, promienie, cienie), mixiny breakpointów
  (mobile-first), **CSS custom properties** dla motywu jasnego i ciemnego.
- Prymitywy budowane samodzielnie: Button, Input, Select, Modal/Drawer, Table, Badge, Toast.
- Bez Tailwinda i bibliotek komponentów. Kierunek wizualny wybierany przed budową widoków
  (`docs/design/kierunki-wizualne.md`, podgląd `/dev/ui`).

## Konsekwencje

- Więcej pracy przy prymitywach (dostępność modali, focus trap) – ale to materiał do działu Front-end.
- Kontrast WCAG AA weryfikowany liczbowo dla każdej pary kolorów w obu motywach.
