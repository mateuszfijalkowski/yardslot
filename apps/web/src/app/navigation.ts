import type { CurrentUser } from '@yardslot/shared';
import type { IconName } from '../components/icons/names';
import { pl } from '../i18n/pl';

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
}

/** Pozycje menu zależne od roli. Bez logowania aplikacja pokazuje tylko ekran logowania (ADR 0015). */
export function navItemsFor(user: CurrentUser | null | undefined): NavItem[] {
  if (!user) return [];
  const items: NavItem[] = [];
  if (user.role === 'CARRIER') {
    items.push({ to: '/rezerwacja', label: pl.nav.book, icon: 'calendar' });
    items.push({ to: '/przewoznik', label: pl.nav.carrierPanel, icon: 'truck' });
  } else {
    items.push({ to: '/brama', label: pl.nav.gate, icon: 'barrier' });
    items.push({ to: '/panel', label: pl.nav.staffCalendar, icon: 'viewWeek', end: true });
    if (user.role !== 'GATE') {
      items.push({ to: '/panel/weryfikacja', label: pl.nav.queue, icon: 'hourglass' });
    }
    items.push({ to: '/panel/awizacje', label: pl.nav.appointments, icon: 'viewList' });
    if (user.role !== 'GATE') {
      items.push({ to: '/panel/statystyki', label: pl.nav.stats, icon: 'chart' });
    }
  }
  if (user.role === 'ADMIN') {
    items.push({ to: '/admin', label: pl.nav.admin, icon: 'settings' });
  }
  return items;
}

/** Domyślny widok po zalogowaniu zależnie od roli. */
export function homeFor(user: CurrentUser): string {
  if (user.role === 'CARRIER') return '/rezerwacja';
  return user.role === 'GATE' ? '/brama' : '/panel';
}
