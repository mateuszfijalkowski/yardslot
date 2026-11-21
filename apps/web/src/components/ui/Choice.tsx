import { type InputHTMLAttributes, type ReactNode, type Ref, useId } from 'react';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/names';
import styles from './Choice.module.scss';
import { cx } from './cx';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

export function Checkbox({ label, className, ref, ...props }: CheckboxProps) {
  return (
    <label className={cx(styles.choice, className)}>
      <input ref={ref} type="checkbox" className={styles.box} {...props} />
      <span>{label}</span>
    </label>
  );
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  disabled?: boolean;
}

interface GroupBaseProps<T extends string> {
  /** Nazwa grupy (legenda fieldsetu) – wymagana dla dostępności. */
  legend: ReactNode;
  hideLegend?: boolean;
  name?: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly ChoiceOption<T>[];
  className?: string;
}

export interface RadioGroupProps<T extends string> extends GroupBaseProps<T> {
  vertical?: boolean;
}

export function RadioGroup<T extends string>({
  legend,
  hideLegend,
  name,
  value,
  onChange,
  options,
  vertical,
  className,
}: RadioGroupProps<T>) {
  const autoName = useId();
  return (
    <fieldset className={cx(styles.group, className)}>
      <legend className={hideLegend ? styles.legendHidden : styles.legend}>{legend}</legend>
      <div className={cx(styles.options, vertical && styles.vertical)}>
        {options.map((option) => (
          <label key={option.value} className={styles.choice}>
            <input
              type="radio"
              className={styles.box}
              name={name ?? autoName}
              value={option.value}
              checked={value === option.value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export interface SegmentedControlProps<T extends string> extends GroupBaseProps<T> {
  fullWidth?: boolean;
  /** Na telefonie pokaż same ikony (etykiety zostają dla czytników ekranu). */
  compactOnMobile?: boolean;
}

/**
 * Przełącznik segmentowy na natywnych radio – strzałki zmieniają wybór, Tab przechodzi dalej,
 * czytnik ekranu ogłasza „przycisk opcji, 2 z 3”.
 */
export function SegmentedControl<T extends string>({
  legend,
  hideLegend = true,
  name,
  value,
  onChange,
  options,
  fullWidth,
  compactOnMobile,
  className,
}: SegmentedControlProps<T>) {
  const autoName = useId();
  return (
    <fieldset className={cx(styles.group, className)}>
      <legend className={hideLegend ? styles.legendHidden : styles.legend}>{legend}</legend>
      <div className={cx(styles.segmented, fullWidth && styles.fullWidth)}>
        {options.map((option) => (
          <label key={option.value} className={styles.segment}>
            <input
              type="radio"
              name={name ?? autoName}
              value={option.value}
              checked={value === option.value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
            />
            <span>
              {option.icon && <Icon name={option.icon} size={18} />}
              <span className={compactOnMobile && option.icon ? styles.iconOnlyLabel : undefined}>
                {option.label}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
