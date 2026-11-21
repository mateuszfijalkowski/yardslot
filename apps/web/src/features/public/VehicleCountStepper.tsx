import { useId } from 'react';
import { IconButton } from '../../components/ui/Button';
import { pl } from '../../i18n/pl';
import styles from './VehicleCountStepper.module.scss';

interface VehicleCountStepperProps {
  value: number;
  max: number;
  onChange: (value: number) => void;
}

/** Liczba aut: duże przyciski −/+ (rękawice, telefon) i pole liczbowe dla klawiatury. */
export function VehicleCountStepper({ value, max, onChange }: VehicleCountStepperProps) {
  const id = useId();
  const clamp = (n: number) => Math.min(Math.max(n, 1), max);
  return (
    <div className={styles.stepper}>
      <label htmlFor={id} className={styles.label}>
        {pl.publicCalendar.vehicleCount}
      </label>
      <div className={styles.row}>
        <IconButton
          icon="chevronLeft"
          variant="secondary"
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
          label={pl.publicCalendar.increase}
          disabled={value >= max}
          onClick={() => onChange(clamp(value + 1))}
        />
      </div>
    </div>
  );
}
