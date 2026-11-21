import { LUCIDE_FILLED, lucideIcons } from './lucide-set';
import type { IconName } from './names';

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
}

/** Ikona z zestawu lucide-react (wybór z E2a – ADR 0011). */
export function Icon({ name, size = 20, label, className }: IconProps) {
  const LucideComponent = lucideIcons[name];
  const a11y = label
    ? ({ role: 'img', 'aria-label': label } as const)
    : ({ 'aria-hidden': true, focusable: false } as const);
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
