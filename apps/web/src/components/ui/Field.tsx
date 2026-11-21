import {
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
} from 'react';
import { pl } from '../../i18n/pl';
import { Icon } from '../icons/Icon';
import { cx } from './cx';
import { FieldContext, useFieldControl } from './field-context';
import styles from './Field.module.scss';

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  /** Błąd walidacji – ustawia `aria-invalid` i jest powiązany z kontrolką przez `aria-describedby`. */
  error?: ReactNode;
  /** Ostrzeżenie, które nie blokuje wysłania (np. niezgodna cyfra kontrolna VIN). */
  warning?: ReactNode;
  required?: boolean;
  /** Oznacz pole jako opcjonalne (w formularzach, gdzie większość pól jest wymagana). */
  optional?: boolean;
  id?: string;
  className?: string;
  children: ReactNode;
}

/** Pole formularza: etykieta, podpowiedź, kontrolka, komunikat błędu/ostrzeżenia – w poprawnych relacjach ARIA. */
export function Field({
  label,
  hint,
  error,
  warning,
  required = false,
  optional = false,
  id,
  className,
  children,
}: FieldProps) {
  const autoId = useId();
  const controlId = id ?? `field-${autoId}`;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const messageId = error || warning ? `${controlId}-msg` : undefined;
  const describedBy = [hintId, messageId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cx(styles.field, className)}>
      <label htmlFor={controlId} className={styles.label}>
        {label}
        {required && (
          <span className={styles.marker} aria-hidden="true">
            *
          </span>
        )}
        {optional && <span className={styles.marker}>({pl.ui.optional})</span>}
      </label>
      <FieldContext.Provider
        value={{ id: controlId, describedBy, invalid: Boolean(error), required }}
      >
        {children}
      </FieldContext.Provider>
      {/* Podpowiedź pod polem – w formularzach dwukolumnowych pola leżą równo w rzędach. */}
      {hint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
      {error ? (
        <p id={messageId} className={cx(styles.message, styles.error)}>
          <Icon name="error" size={16} />
          <span>{error}</span>
        </p>
      ) : (
        warning && (
          <p id={messageId} className={cx(styles.message, styles.warning)}>
            <Icon name="warning" size={16} />
            <span>{warning}</span>
          </p>
        )
      )}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Krój monospace + wersaliki (rejestracje, VIN, kody). */
  mono?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function Input({ mono, className, ref, ...props }: InputProps) {
  const merged = useFieldControl(props);
  return (
    <input ref={ref} className={cx(styles.control, mono && styles.mono, className)} {...merged} />
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  mono?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}

export function Textarea({ mono, className, ref, ...props }: TextareaProps) {
  const merged = useFieldControl(props);
  return (
    <textarea
      ref={ref}
      className={cx(styles.control, styles.textarea, mono && styles.mono, className)}
      {...merged}
    />
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  ref?: Ref<HTMLSelectElement>;
}

/** Natywny `<select>` – najlepsza obsługa na telefonach i przez czytniki ekranu. */
export function Select({ className, ref, children, ...props }: SelectProps) {
  const merged = useFieldControl(props);
  return (
    <span className={styles.selectWrap}>
      <select ref={ref} className={cx(styles.control, styles.select, className)} {...merged}>
        {children}
      </select>
      <Icon name="chevronDown" size={18} className={styles.icon} />
    </span>
  );
}
