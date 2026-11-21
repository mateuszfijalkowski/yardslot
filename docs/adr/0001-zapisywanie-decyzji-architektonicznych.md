# ADR 0001: Zapisywanie decyzji architektonicznych

- Status: zaakceptowana
- Data: 2026-11-21

## Kontekst

Projekt powstaje etapami przez dwa miesiące. Decyzje (wybór bibliotek,
odstępstwa od pierwotnego planu, kompromisy) trzeba umieć uzasadnić, a po kilku tygodniach
łatwo zapomnieć, dlaczego coś zrobiono tak, a nie inaczej.

## Decyzja

Każdą istotną decyzję zapisujemy jako krótki dokument ADR (Architecture Decision Record) w `docs/adr/`,
numerowany `NNNN-tytul.md`, w formacie: Kontekst → Decyzja → Konsekwencje (+ rozważone alternatywy).
ADR nie jest edytowany po przyjęciu – zmiana decyzji to nowy ADR, który „zastępuje” poprzedni.

## Konsekwencje

- Uzasadnienia wyboru technologii są zebrane w jednym miejscu.
- Niewielki narzut przy każdej większej decyzji.
