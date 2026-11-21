import type { CSSProperties, ReactNode } from 'react';
import type { Tone } from '../../domain/status-ui';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/names';
import { cx } from './cx';
import styles from './Feedback.module.scss';

const TONE_ICON: Record<Tone, IconName> = {
  info: 'info',
  success: 'checkCircle',
  warning: 'warning',
  danger: 'error',
  neutral: 'info',
  inactive: 'ban',
};

export interface AlertProps {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  icon?: IconName;
  /**
   * `alert` – komunikat pilny, ogłaszany natychmiast (np. błąd zapisu);
   * `status` – informacja ogłaszana uprzejmie; brak – treść statyczna.
   */
  role?: 'alert' | 'status';
  className?: string;
}

export function Alert({ tone = 'info', title, children, icon, role, className }: AlertProps) {
  return (
    <div className={cx(styles.alert, styles[tone], className)} role={role}>
      <Icon name={icon ?? TONE_ICON[tone]} size={22} />
      {title && <p className={styles.alertTitle}>{title}</p>}
      {children && <div className={styles.alertBody}>{children}</div>}
    </div>
  );
}

export interface CardProps {
  title?: ReactNode;
  /** Poziom nagłówka tytułu (domyślnie h2). */
  headingLevel?: 2 | 3;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Card({ title, headingLevel = 2, actions, children, className }: CardProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section className={cx(styles.card, className)}>
      {(title || actions) && (
        <header className={styles.cardHeader}>
          {title && <Heading className={styles.cardTitle}>{title}</Heading>}
          {actions}
        </header>
      )}
      <div className={styles.cardBody}>{children}</div>
    </section>
  );
}

export function Skeleton({
  width = '100%',
  height = '1em',
  className,
}: {
  width?: CSSProperties['width'];
  height?: CSSProperties['height'];
  className?: string;
}) {
  return (
    <span className={cx(styles.skeleton, className)} style={{ width, height }} aria-hidden="true" />
  );
}

export interface EmptyStateProps {
  icon?: IconName;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon = 'search', title, description, action }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      <Icon name={icon} size={40} />
      <p className={styles.emptyTitle}>{title}</p>
      {description && <p>{description}</p>}
      {action && <div className={styles.emptyAction}>{action}</div>}
    </div>
  );
}
