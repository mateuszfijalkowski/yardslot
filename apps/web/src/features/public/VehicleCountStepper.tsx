import { useId } from 'react';
import { IconButton } from '../../components/ui/Button';
import { cx } from '../../components/ui/cx';
import { pl } from '../../i18n/pl';
import styles from './VehicleCountStepper.module.scss';

interface VehicleCountStepperProps {
  value: number;
  max: number;
  onChange: (value: number) => void;
  /** Etykieta obok przycisków (kompaktowy pasek nad kalendarzem). */
  inline?: boolean;
}

/** Liczba aut: duże przyciski −/+ (rękawice, telefon) i pole liczbowe dla klawiatury. */
export function VehicleCountStepper({ value, max, onChange, inline }: VehicleCountStepperProps) {
  const id = useId();
  const clamp = (n: number) => Math.min(Math.max(n, 1), max);
  return (
    <div className={cx(styles.stepper, inline && styles.inline)}>
      <label htmlFor={id} className={styles.label}>
        {pl.publicCalendar.vehicleCount}
      </label>
      <div className={styles.row}>
        <IconButton
          icon="chevronLeft"
          variant="secondary"
          size={inline ? 'sm' : 'md'}
          label={pl.publicCalendar.decrease}
          disabled={value <= 1}
          onClick={() => onChange(clamp(value - 1))}
        />
        <input
          id={id}
          className={styles.input}
          type="number"
          inputMode="numeric"
          min={1}
          max={max}
          value={value}
          onChange={(e) => onChange(clamp(Number(e.target.value) || 1))}
        />
        <IconButton
          icon="chevronRight"
          variant="secondary"
          size={inline ? 'sm' : 'md'}
          label={pl.publicCalendar.increase}
          disabled={value >= max}
          onClick={() => onChange(clamp(value + 1))}
        />
      </div>
    </div>
  );
}
