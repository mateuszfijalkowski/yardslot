import { expect, type APIRequestContext, test } from '@playwright/test';
import { E2E_API_PORT, MAILPIT_URL } from '../e2e-env.js';
import { loginAs } from './helpers.js';

const API = `http://localhost:${E2E_API_PORT}/api/v1`;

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
 * Pełna ścieżka powiadomień: rezerwacja gościa → mail w Mailpit → link zarządzania
 * (uzupełnienie VIN) → zatwierdzenie przez dyspozytora → mail z potwierdzeniem, QR i .ics.
 * Jeden przebieg (desktop) – maile i kolejka nie zależą od urządzenia.
 */
test('mail „przyjęte” → link zarządzania → potwierdzenie z QR i .ics', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chrome', 'Jeden przebieg wystarczy');
  const email = `e2e-${Date.now()}-${testInfo.retry}@example.com`;

  // Rezerwacja przez API (sam formularz sprawdza booking.spec.ts) – pierwszy wolny termin za 5+ dni.
  let booking: { id: string; referenceNumber: string } | undefined;
  for (let day = 5; day < 15 && !booking; day++) {
    const date = new Date(Date.now() + day * 86_400_000).toISOString().slice(0, 10);
    const slots = (await (
      await request.get(`${API}/public/availability/slots`, { params: { date, vehicleCount: 2 } })
    ).json()) as { slots: { startAt: string }[] };
    const slot = slots.slots[(10 + testInfo.retry * 7) % Math.max(slots.slots.length, 1)];
    if (!slot) continue;
    const res = await request.post(`${API}/public/appointments`, {
      data: {
        type: 'DELIVERY',
        startAt: slot.startAt,
        vehicleCount: 2,
        documentNumber: 'WZ/E2E/MAIL',
        truckPlate: 'WX9999E',
        contactName: 'Ewa Testowa',
        contactEmail: email,
        companyName: 'Transport Testowy E2E',
      },
    });
    if (res.ok()) booking = (await res.json()) as { id: string; referenceNumber: string };
  }
  expect(booking).toBeDefined();

  // 1) Mail „przyjęte” z linkiem zarządzania.
  const received = await waitForMail(request, email, /Przyjęliśmy zgłoszenie/);
  const link = /https?:\/\/\S+\/zarzadzaj\/[A-Za-z0-9_-]{43}/.exec(received.Text)?.[0];
  expect(link).toBeDefined();

  // 2) Gość uzupełnia VIN przez link.
  await page.goto(new URL(link!).pathname);
  await expect(page.getByText(booking!.referenceNumber)).toBeVisible();
  await page.getByLabel(/^Numery VIN/).fill('1M8GDM9AXKP042788');
  await page.getByRole('button', { name: 'Zapisz dane' }).click();
  await expect(page.getByText('Zapisano dane awizacji')).toBeVisible();

  // 3) Dyspozytor zatwierdza z kolejki.
  await loginAs(page, 'dyspozytor@yardslot.test');
  await page.goto(`/panel/awizacje?q=${booking!.referenceNumber}`);
  await page
    .getByRole('button', { name: new RegExp(booking!.referenceNumber) })
    .first()
    .click();
  await page.getByRole('button', { name: 'Zatwierdź' }).click();
  await expect(page.getByText('Awizacja zatwierdzona')).toBeVisible();

  // 4) Mail z potwierdzeniem: QR osadzony, plik .ics, VIN-y uwzględnione.
  const confirmed = await waitForMail(request, email, /potwierdzona/);
  expect(confirmed.Text).toContain('1 z 2');
  expect(confirmed.Inline.map((a) => a.FileName)).toEqual([expect.stringMatching(/\.png$/)]);
  expect(confirmed.Attachments.map((a) => a.FileName)).toEqual([`${booking!.referenceNumber}.ics`]);
});
