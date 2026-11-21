/**
 * Nazwy ikon używanych w aplikacji – wspólny słownik dla obu zestawów (lucide i własny „Sygnał”).
 * Typ `Record<IconName, …>` w zestawach wymusza, że każdy zestaw ma komplet ikon.
 */
export const ICON_NAMES = [
  // Kalendarz i widoki
  'calendar',
  'viewDay',
  'viewWeek',
  'viewMonth',
  'viewList',
  'clock',
  // Domena
  'truck',
  'delivery',
  'pickup',
  'car',
  'barrier',
  'parking',
  'qr',
  'document',
  'note',
  'history',
  // Akcje
  'check',
  'close',
  'plus',
  'edit',
  'trash',
  'search',
  'filter',
  'copy',
  'printer',
  'eye',
  'eyeOff',
  'refresh',
  // Nawigacja
  'chevronLeft',
  'chevronRight',
  'chevronDown',
  'menu',
  'user',
  'logout',
  // Motyw
  'sun',
  'moon',
  'monitor',
  // Komunikaty
  'info',
  'warning',
  'error',
  // Statusy awizacji
  'hourglass',
  'checkCircle',
  'xCircle',
  'ban',
  'flag',
  'clockX',
  // Poziomy zajętości
  'halfCircle',
  'circleFull',
  // Kontakt
  'phone',
  'mail',
  // Administracja, brama, raporty
  'settings',
  'users',
  'key',
  'lock',
  'building',
  'scan',
  'download',
  'chart',
  'shield',
] as const;

export type IconName = (typeof ICON_NAMES)[number];
