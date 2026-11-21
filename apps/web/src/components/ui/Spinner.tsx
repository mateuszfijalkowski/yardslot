import { pl } from '../../i18n/pl';
import { cx } from './cx';
import styles from './Spinner.module.scss';

interface SpinnerProps {
  size?: number;
  /** Bez etykiety spinner jest dekoracyjny (np. w przycisku z `aria-busy`). */
  label?: string | boolean;
  className?: string;
}

export function Spinner({ size = 20, label, className }: SpinnerProps) {
  const text = label === true ? pl.ui.loading : label;
  const spinner = (
    <span
      className={cx(styles.spinner, className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
  if (!text) return spinner;
  return (
    <span role="status">
      {spinner}
      <span className={styles.label}>{text}</span>
    </span>
  );
}
