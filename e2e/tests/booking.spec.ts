import { expect, test } from '@playwright/test';
import { deviceIndex, loginAs, nextStep } from './helpers.js';

/**
 * Rezerwacja od kalendarza do potwierdzenia (W1, W3, W4, W10) – na każdym urządzeniu.
 * Rezerwuje przewoźnik z kontem (ADR 0015); każde urządzenie bierze inną godzinę.
 */
test('przewoźnik: kalendarz → 5 kroków → potwierdzenie z kodem QR', async ({ page }, testInfo) => {
  // Logowanie + kalendarz + 5 kroków formularza: w WebKit na CI potrafi przekroczyć 30 s.
  test.slow();
  await loginAs(page, 'przewoznik2@example.com');
  // Strona startowa przewoźnika: kalendarz dostępności.
  await expect(page).toHaveURL(/\/rezerwacja(\?|$)/);
  await expect(page.getByRole('heading', { level: 1, name: 'Zarezerwuj przyjazd' })).toBeVisible();
  await expect(page.getByText('Plac Demo YardSlot')).toBeVisible();
  // Liczba aut w adresie (jak link z kalendarza) – lista godzin od razu dla 2 aut.
  await page.goto('/rezerwacja?auta=2');

  // Pierwszy dzień z wolnymi terminami jest wybrany automatycznie – lista godzin obok kalendarza.
  const slots = page.getByRole('button', { name: /Rezerwuj start o/ });
  await expect(slots.first()).toBeVisible({ timeout: 15_000 });
  // Różne godziny dla urządzeń, powtórzeń i ponownych prób – testy nie konkurują o ten sam termin.
  const offset = deviceIndex(testInfo) * 3 + (testInfo.repeatEachIndex + testInfo.retry) * 13;
  await slots.nth(4 + (offset % 50)).click();

  // Krok 1: termin przeniesiony z kalendarza (zaznaczona godzina).
  await expect(page).toHaveURL(/\/rezerwacja\/formularz\?/);
  await expect(page.getByRole('heading', { name: /Termin/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Rezerwuj start o/, pressed: true })).toBeVisible();
  await nextStep(page, /Laweta i kierowca/);

  // Krok 2: walidacja – bez rejestracji nie przejdzie dalej.
  await page.getByRole('button', { name: 'Dalej' }).click();
  await expect(page.getByText('Numer rejestracyjny: 2–12 liter lub cyfr.')).toBeVisible();
  await page.getByLabel(/^Numer rejestracyjny lawety/).fill('wx 1234e');
  await page.getByLabel(/^Telefon kierowcy/).fill('+48 600 100 200');
  await nextStep(page, /Dokument i VIN/);

  // Krok 3: dokument; błędny VIN podświetlony w analizie linii.
  await page.getByLabel(/^Numer dokumentu/).fill('WZ/E2E/0001');
  await page.getByLabel(/^Numery VIN/).fill('1M8GDM9AXKP042788\nZLY-VIN');
  await expect(page.getByText(/VIN musi mieć 17 znaków/)).toBeVisible();
  await page.getByLabel(/^Numery VIN/).fill('1M8GDM9AXKP042788');
  await nextStep(page, /Kontakt i uwagi/);

  // Krok 4: kontakt z konta (bez pól do wypełnienia), uwagi opcjonalne.
  await expect(page.getByText(/przewoznik2@example\.com/)).toBeVisible();
  await page.getByLabel(/^Uwagi dla placu/).fill('Test E2E – dane fikcyjne.');
  await nextStep(page, /Podsumowanie/);

  // Krok 5: podsumowanie i wysłanie.
  await expect(page.getByText('WX1234E')).toBeVisible();
  await page.getByRole('button', { name: 'Zarezerwuj' }).click();

  // Gdy termin zajęto w międzyczasie (409): komunikat z propozycjami – wybór i ponowne wysłanie.
  const confirmation = page.getByRole('heading', { level: 1, name: 'Awizacja potwierdzona' });
  const conflict = page.getByText('Wybierz jeden z najbliższych wolnych terminów:');
  await expect(async () => {
    if (await conflict.isVisible()) {
      await page.getByRole('alert').getByRole('button').first().click();
      await page.getByRole('button', { name: 'Zarezerwuj' }).click();
    }
    await expect(confirmation).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 20_000 });

  // Potwierdzenie: numer awizacji, status, QR i kod wjazdu; adres przetrwa odświeżenie.
  await expect(page).toHaveURL(/\/rezerwacja\/potwierdzenie\/[0-9a-f-]{36}$/);
  await expect(page.getByText(/YS-\d{4}-\d{6}/).first()).toBeVisible();
  await expect(page.getByText('Potwierdzona').first()).toBeVisible();
  await expect(page.getByRole('img', { name: /Kod QR do okazania przy bramie/ })).toBeVisible();
  await page.reload();
  await expect(confirmation).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
