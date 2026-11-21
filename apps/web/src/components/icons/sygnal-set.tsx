import type { ReactNode } from 'react';
import type { IconName } from './names';

/**
 * Zestaw B: własne ikony „Sygnał” – siatka 24 × 24, kreska 2 px, zakończenia kwadratowe i ostre
 * narożniki (jak oznakowanie poziome i tablice drogowe). Komunikaty w kształtach znaków drogowych:
 * informacja = kwadrat, ostrzeżenie = trójkąt, błąd = ośmiokąt („STOP”), zakaz = koło z ukośnikiem.
 * Elementy pełne mają `fill="currentColor"` i `stroke="none"`.
 */
const dot = (x: number, y: number, s = 2) => (
  <rect x={x} y={y} width={s} height={s} fill="currentColor" stroke="none" />
);

export const sygnalIcons: Record<IconName, ReactNode> = {
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  viewDay: (
    <>
      <rect x="3" y="5" width="18" height="16" />
      <path d="M3 10h18M8 3v4M16 3v4" />
      <rect x="9.5" y="13" width="5" height="5" fill="currentColor" stroke="none" />
    </>
  ),
  viewWeek: (
    <>
      <rect x="3" y="5" width="18" height="16" />
      <path d="M3 10h18M8 3v4M16 3v4" />
      <rect x="6" y="13.5" width="12" height="4" fill="currentColor" stroke="none" />
    </>
  ),
  viewMonth: (
    <>
      <rect x="3" y="5" width="18" height="16" />
      <path d="M3 10h18M8 3v4M16 3v4" />
      {dot(6, 13)}
      {dot(11, 13)}
      {dot(16, 13)}
      {dot(6, 17)}
      {dot(11, 17)}
      {dot(16, 17)}
    </>
  ),
  viewList: (
    <>
      <path d="M9 6h12M9 12h12M9 18h12" />
      {dot(3, 5)}
      {dot(3, 11)}
      {dot(3, 17)}
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  truck: (
    <>
      <path d="M2 6h12v9H2zM14 9h4l4 4v2h-8z" />
      <circle cx="6" cy="17.5" r="2" />
      <circle cx="17.5" cy="17.5" r="2" />
    </>
  ),
  delivery: <path d="M12 3v11M7 9l5 5 5-5M4 15v5h16v-5" />,
  pickup: <path d="M12 14V3M7 8l5-5 5 5M4 15v5h16v-5" />,
  car: (
    <>
      <path d="M3 15v-4l2.5-5h13L21 11v4z" />
      <path d="M3 11h18" />
      <circle cx="7.5" cy="17" r="2" />
      <circle cx="16.5" cy="17" r="2" />
    </>
  ),
  barrier: (
    <>
      <path d="M4 21V8M2 21h4M4 10h17v4H4" />
      <path d="M9 10l-2 4M14 10l-2 4M19 10l-2 4" />
    </>
  ),
  parking: (
    <>
      <rect x="3" y="3" width="18" height="18" />
      <path d="M9 17V7h4a3 3 0 0 1 0 6H9" />
    </>
  ),
  qr: (
    <>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      {dot(5.5, 5.5)}
      {dot(16.5, 5.5)}
      {dot(5.5, 16.5)}
      <path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1" />
    </>
  ),
  document: <path d="M5 3h9l5 5v13H5zM14 3v5h5M8 13h8M8 17h8" />,
  note: <path d="M4 4h16v11l-5 5H4zM15 20v-5h5M8 9h8" />,
  history: <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3 3v5h5M12 7.5V12l3 2" />,
  check: <path d="M4 12.5l5 5L20 6.5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  plus: <path d="M12 4v16M4 12h16" />,
  edit: <path d="M4 20v-4L15 5l4 4L8 20zM13 7l4 4" />,
  trash: <path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21" />
    </>
  ),
  filter: <path d="M3 4h18l-7 9v7l-4-2v-5z" />,
  copy: (
    <>
      <rect x="8" y="8" width="13" height="13" />
      <path d="M16 8V3H3v13h5" />
    </>
  ),
  refresh: (
    <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 3v5h5M4 13a8 8 0 0 0 14.3 4.9L20 16M20 21v-5h-5" />
  ),
  chevronLeft: <path d="M15 5l-7 7 7 7" />,
  chevronRight: <path d="M9 5l7 7-7 7" />,
  chevronDown: <path d="M5 9l7 7 7-7" />,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  user: (
    <>
      <rect x="8" y="3" width="8" height="8" />
      <path d="M4 21v-3l3-4h10l3 4v3z" />
    </>
  ),
  logout: <path d="M10 4H4v16h6M15 8l4 4-4 4M19 12H9" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  monitor: (
    <>
      <rect x="2" y="4" width="20" height="13" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  info: (
    <>
      <rect x="3" y="3" width="18" height="18" />
      <path d="M12 11v6M12 7v1.5" />
    </>
  ),
  warning: <path d="M12 3l10 17H2zM12 9.5v4.5M12 16.5V18" />,
  error: <path d="M8 2h8l6 6v8l-6 6H8l-6-6V8zM12 7v6M12 16v1.5" />,
  hourglass: <path d="M6 3h12M6 21h12M7 3v3l5 6 5-6V3M7 21v-3l5-6 5 6v3" />,
  checkCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M7.5 12.5l3 3 6-6.5" />
    </>
  ),
  xCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </>
  ),
  ban: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6l12.8 12.8" />
    </>
  ),
  flag: <path d="M5 21V3M5 4h13l-3.5 4L18 12H5" />,
  clockX: (
    <>
      <circle cx="10" cy="13" r="7.5" />
      <path d="M10 9v4l2.5 2M16 2.5l5 5M21 2.5l-5 5" />
    </>
  ),
  halfCircle: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
    </>
  ),
  circleFull: <circle cx="12" cy="12" r="8" fill="currentColor" />,
  phone: (
    <path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" />
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" />
      <path d="M3 6l9 7 9-7" />
    </>
  ),
};
