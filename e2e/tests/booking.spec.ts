import { expect, type Page, test } from '@playwright/test';
import { deviceIndex } from './helpers.js';

/**
 * „Dalej” → oczekiwany krok. Klik tylko, gdy krok jeszcze się nie pokazał – w wolnym WebKit (CI)
 * pojedynczy dotyk potrafi trafić w moment przebudowy układu; ponowienie nie przeskoczy kroku.
 */
async function nextStep(page: Page, heading: RegExp): Promise<void> {
  const target = page.getByRole('heading', { level: 2, name: heading });
  await expect(async () => {
    if (!(await target.isVisible())) await page.getByRole('button', { name: 'Dalej' }).click();
    await expect(target).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
}

/**
 * Rezerwacja gościa od kalendarza do potwierdzenia (W3, W4, W10) – na każdym urządzeniu.
 * Dane fikcyjne; każde urządzenie bierze inną godzinę (testy równoległe nie konkurują o termin).
 */
test('gość: wybór godziny → 5 kroków → potwierdzenie z kodem QR', async ({ page }, testInfo) => {
  await page.goto('/?auta=2');

  // Pierwszy dzień z wolnymi terminami jest wybrany automatycznie – lista godzin obok kalendarza.
  const slots = page.getByRole('button', { name: /Rezerwuj start o/ });
  await expect(slots.first()).toBeVisible();
  // Różne godziny dla urządzeń, powtórzeń i ponownych prób – testy nie konkurują o ten sam termin.
  const offset = deviceIndex(testInfo) * 3 + (testInfo.repeatEachIndex + testInfo.retry) * 13;
  await slots.nth(4 + (offset % 50)).click();

  // Krok 1: termin przeniesiony z kalendarza (zaznaczona godzina).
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
  await nextStep(page, /Kontakt/);

  // Krok 4: kontakt.
  await page.getByLabel(/^Imię i nazwisko osoby kontaktowej/).fill('Jan Testowy');
  await page.getByLabel(/^E-mail/).fill('jan.testowy@example.com');
  await page.getByLabel(/^Nazwa firmy/).fill('Transport Testowy E2E');
  await nextStep(page, /Podsumowanie/);

  // Krok 5: podsumowanie i wysłanie.
  await expect(page.getByText('WX1234E')).toBeVisible();
  await page.getByRole('button', { name: 'Wyślij zgłoszenie' }).click();

  // Gdy termin zajęto w międzyczasie (409): komunikat z propozycjami – wybór i ponowne wysłanie.
  const confirmation = page.getByRole('heading', { level: 1, name: 'Zgłoszenie przyjęte' });
  const conflict = page.getByText('Wybierz jeden z najbliższych wolnych terminów:');
  await expect(confirmation.or(conflict)).toBeVisible();
  if (await conflict.isVisible()) {
    await page.getByRole('alert').getByRole('button').first().click();
    await page.getByRole('button', { name: 'Wyślij zgłoszenie' }).click();
  }

  // Potwierdzenie: numer awizacji, status, QR i kod wjazdu.
  await expect(page.getByRole('heading', { level: 1, name: 'Zgłoszenie przyjęte' })).toBeVisible();
  await expect(page.getByText(/YS-\d{4}-\d{6}/).first()).toBeVisible();
  await expect(page.getByText('Do weryfikacji')).toBeVisible();
  await expect(page.getByRole('img', { name: /Kod QR do okazania przy bramie/ })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
