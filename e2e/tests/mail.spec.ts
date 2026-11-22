import { expect, type APIRequestContext, test } from '@playwright/test';
import { DEMO_PASSWORD, E2E_API_PORT, MAILPIT_URL } from '../e2e-env.js';

const API = `http://localhost:${E2E_API_PORT}/api/v1`;
const CARRIER = 'przewoznik3@example.com';

interface MailpitMessage {
  ID: string;
  Subject: string;
}

interface MailpitDetail {
  Text: string;
  Attachments: { FileName: string }[];
  Inline: { FileName: string }[];
}

/** Czeka na mail do adresata o temacie pasującym do wzorca (Mailpit – SMTP w dev i CI). */
async function waitForMail(
  request: APIRequestContext,
  to: string,
  subject: RegExp,
): Promise<MailpitDetail> {
  let found: MailpitMessage | undefined;
  await expect(async () => {
    const res = await request.get(`${MAILPIT_URL}/api/v1/search`, {
      params: { query: `to:"${to}"` },
    });
    const body = (await res.json()) as { messages: MailpitMessage[] };
    found = body.messages.find((m) => subject.test(m.Subject));
    expect(found, `mail „${subject.source}” do ${to}`).toBeDefined();
  }).toPass({ timeout: 20_000 });
  const res = await request.get(`${MAILPIT_URL}/api/v1/message/${found!.ID}`);
  return (await res.json()) as MailpitDetail;
}

/**
 * Pełna ścieżka powiadomień: rezerwacja przewoźnika → mail z potwierdzeniem (QR,
 * .ics, link do panelu) → link wymaga logowania → uzupełnienie VIN w panelu → anulowanie → mail.
 * Jeden przebieg (desktop) – maile i kolejka nie zależą od urządzenia.
 */
test('mail z potwierdzeniem → link do panelu (po zalogowaniu) → anulowanie i mail', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chrome', 'Jeden przebieg wystarczy');

  // Seed odtwarza bazę przy każdym przebiegu (numery awizacji się powtarzają), a Mailpit trzyma
  // maile z poprzednich – czyścimy skrzynkę adresata, żeby nie trafić na stary mail.
  await request.delete(`${MAILPIT_URL}/api/v1/search`, { params: { query: `to:"${CARRIER}"` } });

  // Rezerwacja przez API jako przewoźnik (sam formularz sprawdza booking.spec.ts).
  await request.post(`${API}/auth/login`, { data: { email: CARRIER, password: DEMO_PASSWORD } });
  const csrf = (await request.storageState()).cookies.find((c) => c.name === 'ys_csrf')?.value;
  expect(csrf).toBeDefined();
  let booking: { id: string; referenceNumber: string } | undefined;
  for (let day = 5; day < 15 && !booking; day++) {
    const date = new Date(Date.now() + day * 86_400_000).toISOString().slice(0, 10);
    const slots = (await (
      await request.get(`${API}/availability/slots`, { params: { date, vehicleCount: 2 } })
    ).json()) as { slots: { startAt: string }[] };
    const slot = slots.slots[(10 + testInfo.retry * 7) % Math.max(slots.slots.length, 1)];
    if (!slot) continue;
    const res = await request.post(`${API}/carrier/appointments`, {
      headers: { 'X-CSRF-Token': csrf! },
      data: {
        type: 'DELIVERY',
        startAt: slot.startAt,
        vehicleCount: 2,
        documentNumber: 'WZ/E2E/MAIL',
        truckPlate: 'WX9999E',
      },
    });
    if (res.ok()) booking = (await res.json()) as { id: string; referenceNumber: string };
  }
  expect(booking).toBeDefined();
  const ref = booking!.referenceNumber;

  // 1) Mail z potwierdzeniem: QR osadzony, plik .ics, link do awizacji w panelu (bez tokenu).
  const confirmed = await waitForMail(request, CARRIER, new RegExp(`${ref} potwierdzona`));
  expect(confirmed.Inline.map((a) => a.FileName)).toEqual([expect.stringMatching(/\.png$/)]);
  expect(confirmed.Attachments.map((a) => a.FileName)).toEqual([`${ref}.ics`]);
  const link = /https?:\/\/\S+\/przewoznik\?awizacja=[0-9a-f-]{36}/.exec(confirmed.Text)?.[0];
  expect(link).toContain(booking!.id);

  // 2) Link bez sesji prowadzi do logowania, a po zalogowaniu – do szczegółów awizacji.
  const url = new URL(link!);
  await page.goto(url.pathname + url.search);
  await expect(page).toHaveURL(/\/logowanie\?next=/);
  await page.getByLabel(/^E-mail/).fill(CARRIER);
  await page.getByLabel(/^Hasło/).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  const drawer = page.getByRole('dialog', { name: ref });
  await expect(drawer).toBeVisible();

  // 3) Uzupełnienie VIN-u w panelu.
  await drawer.getByLabel(/^Numery VIN/).fill('1M8GDM9AXKP042788');
  await drawer.getByRole('button', { name: 'Zapisz dane' }).click();
  await expect(page.getByText('Zapisano dane awizacji')).toBeVisible();

  // 4) Anulowanie → mail z plikiem .ics usuwającym wydarzenie z kalendarza.
  await drawer.getByRole('button', { name: 'Anuluj awizację' }).click();
  const dialog = page.getByRole('dialog', { name: 'Anulować awizację?' });
  await dialog.getByRole('button', { name: 'Anuluj awizację' }).click();
  await expect(page.getByText('Awizacja anulowana')).toBeVisible();
  const cancelled = await waitForMail(request, CARRIER, new RegExp(`${ref} anulowana`));
  expect(cancelled.Attachments.map((a) => a.FileName)).toEqual([`${ref}.ics`]);
});
