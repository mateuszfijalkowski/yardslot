# ADR 0015: Rezerwacje tylko dla przewoźników z kontem, aplikacja za logowaniem

- Status: zaakceptowana
- Data: 2026-11-22
- Zmienia: pierwotny model hybrydowy przewoźników, ADR 0012 (token linku zarządzania),
  ADR 0013 (publiczny kanał SSE), ADR 0014 (anonimizacja danych gości)

## Kontekst

Do E4 rezerwować mógł także gość bez konta: publiczny formularz tworzył awizację
`PENDING_VERIFICATION`, a gość zarządzał nią przez link z maila. Przed E5 (utwardzenie
bezpieczeństwa) Mateusz zwrócił uwagę na nadużycia. Kod potwierdził problem:

- formularz był publiczny (nie był ukrytym linkiem), chroniły go tylko limit 10 żądań/min z IP
  i honeypot;
- zgłoszenie gościa zajmowało pojemność placu od razu, zanim dyspozytor je zobaczył. Jedna osoba
  mogła w kilka minut zablokować kalendarz fałszywymi dostawami i odbiorami, a prawdziwi przewoźnicy
  widzieliby „brak miejsc” (odmowa usługi na poziomie logiki biznesowej);
- gość omijał weryfikację umowy i polisy OCP z E4, obowiązkową dla przewoźników z kontem.

Wymagania z PDF (W1–W16) nie wymagają rezerwacji bez konta. Model hybrydowy był decyzją
projektową z briefu, a nie wymogiem prowadzących.

## Decyzja

1. **Rezerwują tylko przewoźnicy z kontem.** Konto firmy zakłada administrator po zawarciu umowy
   i weryfikacji OCP (Administracja → Przewoźnicy, Użytkownicy z rolą Przewoźnik). Jedyna droga
   rezerwacji to `POST /carrier/appointments`.
2. **Wszystko poza logowaniem wymaga sesji.** Kalendarz dostępności (`/availability`,
   `/availability/slots`, `/availability/yard`) i kanał SSE dostępności (`/availability/events`)
   są dostępne dla każdej zalogowanej roli. Obłożenie placu nie jest publiczne. Strona główna
   przekierowuje na logowanie albo na widok startowy roli (przewoźnik: `/rezerwacja`).
3. **Usunięte:** formularz gościa, link zarządzania (`/zarzadzaj/:token`, tabela `ManageToken`),
   honeypot, aktor `GUEST` w historii awizacji, kolumna `companyName`. `carrierCompanyId` jest
   teraz wymagane (`NOT NULL`). Migracja usuwa awizacje gości. W repo są to wyłącznie fikcyjne
   dane demo, a seed i tak tworzy bazę od nowa.
4. **Nowa reguła placu `requireDispatcherApproval`** (dane w bazie, edytowane przez admina,
   domyślnie wyłączona – decyzja Mateusza, wariant a). Gdy jest wyłączona, przewoźnik z ważną
   umową i OCP dostaje potwierdzenie od razu. Gdy jest włączona, nowa awizacja ma
   status `PENDING_VERIFICATION`, a przełożenie potwierdzonej awizacji przez przewoźnika wraca
   do weryfikacji (`statusAfterReschedule`). Personel przekłada bez ponownej weryfikacji. Ścieżka
   zatwierdzania z E1–E3 (kolejka, odrzucenie z powodem, mail „przyjęte”) pozostaje w użyciu.
5. **Maile** zawierają link do awizacji w panelu (`/przewoznik?awizacja=<id>`). Link wymaga
   logowania, więc w mailu nie ma żadnego tokenu dostępu. Plik `.ics` pobiera się w panelu
   (`GET /carrier/appointments/:id/ics`, tylko własna awizacja).
6. **RODO:** retencja obejmuje dane osobowe w każdej awizacji: osobę kontaktową, kierowcę i uwagi
   (`personalDataRetentionDays`, zadanie `anonymize-personal-data`). Zostają dane do statystyk:
   firma, termin, liczba aut i status.

## Rozważone alternatywy

| Wariant                                                            | Dlaczego nie                                                                                                                   |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Gość zostaje + CAPTCHA (np. Turnstile, reCAPTCHA)                  | Zewnętrzna usługa i klucze; boty z farm rozwiązujących CAPTCHA nadal przejdą; zgłoszenia i tak trafiają do kolejki dyspozytora |
| Gość zostaje, pojemność zajęta dopiero po kliknięciu linku z maila | Ogranicza blokadę, ale nie spam w kolejce dyspozytora; jednorazowe skrzynki są darmowe; dużo dodatkowej logiki (wygasanie)     |
| Samodzielna rejestracja firmy z akceptacją admina                  | Większy zakres (formularz, weryfikacja e-maila, kolejka wniosków); można dodać później – patrz backlog                         |
| Publiczny podgląd kalendarza bez rezerwacji                        | Ujawnia obłożenie placu konkurencji; Mateusz wybrał „wszystko po zalogowaniu”                                                  |

## Konsekwencje

- Powierzchnia ataku bez uwierzytelnienia to tylko logowanie (limit prób, blokada konta), odświeżenie
  sesji, wylogowanie i `/health`. Kontrola uprawnień dotyczy każdej rezerwacji: rola, firma, umowa
  i OCP.
- Rezerwacja wymaga konta, co odpowiada praktyce placów współpracujących ze stałymi przewoźnikami
  (umowa i OCP są i tak warunkiem wjazdu).
- Testy: e2e API rezerwują jako przewoźnik (`test/booking-helpers.ts`), nowe testy obejmują regułę
  zatwierdzania, `.ics` z kontrolą własności i 401 dla dostępności bez logowania. Playwright
  sprawdza przekierowanie na logowanie, rezerwację przewoźnika przez formularz i ścieżkę maili
  z logowaniem z linku.
- Backlog: wniosek o konto dla nowej firmy (wariant z tabeli), jeśli okaże się potrzebny.
