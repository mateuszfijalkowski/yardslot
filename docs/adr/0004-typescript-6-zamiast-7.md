# ADR 0004: TypeScript 6.0 zamiast 7.0

- Status: zaakceptowana
- Data: 2026-11-21

## Kontekst

W npm tag `latest` pakietu `typescript` wskazuje na **7.0.2** – nowy, natywny kompilator. Sprawdzenie
zależności (21.11.2026):

| Narzędzie                | Wymagany TypeScript               |
| ------------------------ | --------------------------------- |
| `typescript-eslint` 8.73 | `>=4.8.4 <6.1.0`                  |
| `ts-jest` 29.4           | `>=4.3 <7`                        |
| `@nestjs/cli` 12.0       | `~6.0.2` (zależność bezpośrednia) |

## Decyzja

Używamy **TypeScript 6.0.3** (przypięty w katalogu pnpm), w trybie `strict` z dodatkowymi flagami
(`noUncheckedIndexedAccess`, `noImplicitOverride`).

## Alternatywy

- **TS 7** – szybszy, ale lint z informacją o typach i CLI Nesta jeszcze go nie wspierają.

## Konsekwencje

- Aktualizacja do TS 7, gdy typescript-eslint i Nest CLI ogłoszą wsparcie (jedna zmiana w `catalog:`).
