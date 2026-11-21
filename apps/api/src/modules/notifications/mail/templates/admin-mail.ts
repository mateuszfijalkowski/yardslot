import { differenceInCalendarDays, format } from 'date-fns';
import { pl } from 'date-fns/locale';
import { plural } from '../../../../common/format/pl-format.js';
import { renderMail, type RenderedMail } from './layout.js';

/** Ostrzeżenie dla admina: OCP firm przewozowych wygasa w ciągu 14 dni. */
export function renderOcpExpiringMail(
  companies: { name: string; ocpValidUntil: Date; ocpInsurer: string }[],
  adminUrl: string,
  now: Date,
): RenderedMail {
  const count = companies.length;
  return renderMail(`OCP wygasa: ${count} ${plural(count, ['firma', 'firmy', 'firm'])}`, {
    preheader: 'Polisy OCP przewoźników wygasają w ciągu 14 dni.',
    title: 'Wygasające polisy OCP',
    badge: { label: 'Wymaga uwagi', tone: 'warning' },
    paragraphs: [
      'Polisy OCP poniższych przewoźników wygasają w ciągu 14 dni. Po wygaśnięciu przewoźnik nie zarezerwuje nowej awizacji, dopóki nie zaktualizujesz danych polisy.',
    ],
    details: companies.map((c) => {
      const days = differenceInCalendarDays(c.ocpValidUntil, now);
      return [
        c.name,
        `${format(c.ocpValidUntil, 'd MMMM yyyy', { locale: pl })} (za ${days} ${plural(days, ['dzień', 'dni', 'dni'])}) · ${c.ocpInsurer}`,
      ];
    }),
    action: { label: 'Otwórz listę przewoźników', url: adminUrl },
  });
}
