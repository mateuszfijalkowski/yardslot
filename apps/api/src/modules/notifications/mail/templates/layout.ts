/**
 * Szablon bazowy maili w stylu aplikacji („Sygnał”: żółty pasek, ciemny tekst, wysoki kontrast).
 * HTML tabelowy ze stylami inline – tak renderuje się poprawnie w klientach pocztowych
 * (Outlook, Gmail, Apple Mail). Do każdego maila powstaje też wersja tekstowa.
 */

const C = {
  bg: '#F4F3EF',
  surface: '#FFFFFF',
  border: '#D9D6CC',
  text: '#1B1C1E',
  muted: '#55565A',
  primary: '#FFC20E',
  link: '#6B4E00',
} as const;

const TONES = {
  success: { bg: '#DDF2E3', text: '#14532D' },
  warning: { bg: '#FFEFC0', text: '#5E4400' },
  danger: { bg: '#FADFDB', text: '#861B11' },
  info: { bg: '#DCEBFB', text: '#0B3D78' },
  inactive: { bg: '#EEE5F9', text: '#4A2479' },
} as const;
export type MailTone = keyof typeof TONES;

/** Escaping HTML – wszystkie wartości z bazy przechodzą przez tę funkcję. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface MailContent {
  /** Krótki tekst widoczny w skrzynce obok tematu. */
  preheader: string;
  title: string;
  /** Plakietka statusu (kolor + tekst – nie tylko kolor). */
  badge?: { label: string; tone: MailTone };
  /** Akapity wprowadzenia (zwykły tekst). */
  paragraphs: string[];
  /** Ramka z ważną informacją (np. powód odrzucenia). */
  callout?: { title: string; body: string; tone: MailTone };
  /** Tabela szczegółów: etykieta → wartość (opcjonalnie krojem maszynowym – kody, rejestracje). */
  details?: [label: string, value: string, mono?: boolean][];
  /** Obrazek osadzony (QR) z podpisem. */
  image?: { cid: string; alt: string; caption: string };
  action?: { label: string; url: string };
  /** Drobny tekst pod przyciskiem (np. ważność linku). */
  note?: string;
}

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

export function renderMail(subject: string, content: MailContent): RenderedMail {
  return { subject, html: renderHtml(content), text: renderText(content) };
}

function renderHtml(c: MailContent): string {
  const p = (text: string) =>
    `<p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:${C.text}">${escapeHtml(text)}</p>`;

  const badge = c.badge
    ? `<p style="margin:0 0 16px"><span style="display:inline-block;padding:4px 10px;border-radius:4px;background:${TONES[c.badge.tone].bg};color:${TONES[c.badge.tone].text};font-weight:700;font-size:14px">${escapeHtml(c.badge.label)}</span></p>`
    : '';

  const callout = c.callout
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse"><tr><td style="padding:12px 16px;background:${TONES[c.callout.tone].bg};border-left:4px solid ${TONES[c.callout.tone].text};color:${TONES[c.callout.tone].text}"><strong style="display:block;margin-bottom:4px">${escapeHtml(c.callout.title)}</strong>${escapeHtml(c.callout.body).replace(/\n/g, '<br>')}</td></tr></table>`
    : '';

  const details = c.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse;border-top:1px solid ${C.border}">${c.details
        .map(
          ([label, value, mono]) =>
            `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid ${C.border};color:${C.muted};font-size:14px;vertical-align:top;white-space:nowrap">${escapeHtml(label)}</td><td style="padding:8px 0;border-bottom:1px solid ${C.border};color:${C.text};font-size:15px;font-weight:600${mono ? ';font-family:ui-monospace,Consolas,monospace' : ''}">${escapeHtml(value)}</td></tr>`,
        )
        .join('')}</table>`
    : '';

  const image = c.image
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px"><tr><td style="padding:12px;border:1px solid ${C.border};background:#FFFFFF;text-align:center"><img src="cid:${c.image.cid}" width="180" height="180" alt="${escapeHtml(c.image.alt)}" style="display:block;width:180px;height:180px"><span style="display:block;margin-top:8px;font-size:14px;color:${C.muted}">${escapeHtml(c.image.caption)}</span></td></tr></table>`
    : '';

  const action = c.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 12px"><tr><td style="border-radius:6px;background:${C.primary}"><a href="${escapeHtml(c.action.url)}" style="display:inline-block;padding:14px 22px;color:${C.text};font-weight:700;font-size:16px;text-decoration:none">${escapeHtml(c.action.label)}</a></td></tr></table>`
    : '';

  const note = c.note
    ? `<p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:${C.muted}">${escapeHtml(c.note)}</p>`
    : '';

  return `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(c.title)}</title>
</head>
<body style="margin:0;padding:0;background:${C.bg};font-family:Arial,Helvetica,sans-serif">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(c.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${C.surface};border:1px solid ${C.border};border-top:6px solid ${C.primary}">
<tr><td style="padding:20px 24px 4px">
<span style="display:inline-block;padding:4px 8px;background:${C.primary};color:${C.text};font-weight:800;letter-spacing:1px;font-size:14px">YARDSLOT</span>
</td></tr>
<tr><td style="padding:12px 24px 16px">
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;color:${C.text};text-transform:uppercase;letter-spacing:.5px">${escapeHtml(c.title)}</h1>
${badge}${c.paragraphs.map(p).join('')}${callout}${details}${image}${action}${note}
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid ${C.border};font-size:12px;line-height:1.5;color:${C.muted}">
Wiadomość wysłana automatycznie przez system awizacji YardSlot (projekt demonstracyjny, dane fikcyjne). Nie odpowiadaj na nią.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function renderText(c: MailContent): string {
  const lines: string[] = [c.title.toUpperCase(), ''];
  if (c.badge) lines.push(`Status: ${c.badge.label}`, '');
  lines.push(...c.paragraphs.flatMap((text) => [text, '']));
  if (c.callout) lines.push(`${c.callout.title}:`, c.callout.body, '');
  if (c.details?.length) {
    lines.push(...c.details.map(([label, value]) => `${label}: ${value}`), '');
  }
  if (c.image) lines.push(c.image.caption, '');
  if (c.action) lines.push(`${c.action.label}: ${c.action.url}`, '');
  if (c.note) lines.push(c.note, '');
  lines.push('--', 'YardSlot – wiadomość automatyczna (projekt demonstracyjny, dane fikcyjne).');
  return lines.join('\n');
}
