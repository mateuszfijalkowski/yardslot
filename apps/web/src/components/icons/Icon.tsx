import { useContext } from 'react';
import { type IconSet, IconSetContext } from './icon-set';
import { LUCIDE_FILLED, lucideIcons } from './lucide-set';
import type { IconName } from './names';
import { sygnalIcons } from './sygnal-set';

export interface IconProps {
  name: IconName;
  /** Rozmiar w px (domyślnie 20; w przyciskach bramy 24–28). */
  size?: number;
  /**
   * Etykieta dla czytników ekranu. Bez niej ikona jest dekoracyjna (`aria-hidden`) –
   * znaczenie musi nieść tekst obok (status nigdy nie jest przekazywany samą ikoną ani kolorem).
   */
  label?: string;
  className?: string;
  /** Wymuszenie zestawu (porównanie na /dev/ui). */
  set?: IconSet;
}

export function Icon({ name, size = 20, label, className, set }: IconProps) {
  const contextSet = useContext(IconSetContext);
  const active = set ?? contextSet;
  const a11y = label
    ? ({ role: 'img', 'aria-label': label } as const)
    : ({ 'aria-hidden': true, focusable: false } as const);

  if (active === 'lucide') {
    const LucideComponent = lucideIcons[name];
    return (
      <LucideComponent
        size={size}
        strokeWidth={2}
        className={className}
        fill={LUCIDE_FILLED.has(name) ? 'currentColor' : 'none'}
        data-icon={name}
        {...a11y}
      />
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      data-icon={name}
      {...a11y}
    >
      {sygnalIcons[name]}
    </svg>
  );
}
