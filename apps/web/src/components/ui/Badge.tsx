import type { AppointmentStatus, OccupancyLevel } from '@yardslot/shared';
import type { ReactNode } from 'react';
import { APPOINTMENT_STATUS_UI, OCCUPANCY_UI, type Tone } from '../../domain/status-ui';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/names';
import styles from './Badge.module.scss';
import { cx } from './cx';

export interface BadgeProps {
  tone?: Tone;
  icon?: IconName;
  size?: 'md' | 'lg';
  className?: string;
  children: ReactNode;
}

export function Badge({ tone = 'neutral', icon, size = 'md', className, children }: BadgeProps) {
  return (
    <span className={cx(styles.badge, styles[tone], size === 'lg' && styles.lg, className)}>
      {icon && <Icon name={icon} size={size === 'lg' ? 18 : 16} />}
      <span>{children}</span>
    </span>
  );
}

/** Status awizacji: kolor + ikona + tekst (nigdy sam kolor). */
export function StatusBadge({
  status,
  size,
  className,
}: {
  status: AppointmentStatus;
  size?: 'md' | 'lg';
  className?: string;
}) {
  const ui = APPOINTMENT_STATUS_UI[status];
  return (
    <Badge tone={ui.tone} icon={ui.icon} size={size} className={className}>
      {ui.label}
    </Badge>
  );
}

/** Poziom zajętości dnia/terminu: kolor + ikona (✓ ◐ ● ✕) + tekst. */
export function OccupancyBadge({
  level,
  size,
  className,
}: {
  level: OccupancyLevel;
  size?: 'md' | 'lg';
  className?: string;
}) {
  const ui = OCCUPANCY_UI[level];
  return (
    <Badge tone={ui.tone} icon={ui.icon} size={size} className={className}>
      {ui.label}
    </Badge>
  );
}
