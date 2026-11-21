import { analyzeVinList, splitVinText, type VinListItem } from '@yardslot/shared';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { Icon } from '../../components/icons/Icon';
import { cx } from '../../components/ui/cx';
import { Field, Textarea } from '../../components/ui/Field';
import { pl } from '../../i18n/pl';
import styles from './VinListField.module.scss';

interface VinListFieldProps {
  value: string;
  registration: UseFormRegisterReturn<'vinText'>;
  /** Oczekiwana liczba VIN-ów (liczba aut). */
  expected: number;
  required: boolean;
  error?: string | undefined;
  /** Własna podpowiedź dla dostawy (domyślnie: „uzupełnisz później przez link z maila”). */
  deliveryHint?: string;
}

function problem(item: VinListItem): { kind: 'error' | 'warning'; text: string } | null {
  if (item.error) return { kind: 'error', text: pl.booking.vinErrors[item.error] };
  if (item.duplicate) return { kind: 'error', text: pl.booking.vinErrors.duplicate };
  if (item.checkDigitMismatch) return { kind: 'warning', text: pl.booking.vinErrors.checkDigit };
  return null;
}

/**
 * Lista VIN-ów wklejana po jednym w linii (np. z arkusza) z analizą każdej linii na żywo:
 * błąd formatu, duplikat, ostrzeżenie o cyfrze kontrolnej (w UE nieobowiązkowa).
 */
export function VinListField({
  value,
  registration,
  expected,
  required,
  error,
  deliveryHint = pl.booking.vinsHintDelivery,
}: VinListFieldProps) {
  const lines = splitVinText(value);
  const analysis = analyzeVinList(lines);
  const hasProblems = analysis.some((item) => problem(item) !== null);

  return (
    <div className={styles.wrap}>
      <Field
        label={pl.booking.vins}
        hint={required ? pl.booking.vinsHintPickup(expected) : deliveryHint}
        error={error}
        required={required}
        optional={!required}
      >
        <Textarea
          mono
          rows={Math.min(Math.max(expected, 3), 10)}
          spellCheck={false}
          {...registration}
        />
      </Field>
      {lines.length > 0 && (
        <div className={styles.analysis} aria-live="polite">
          <p className={cx(styles.count, lines.length > expected && styles.over)}>
            {pl.booking.vinCount(lines.length, expected)}
          </p>
          {hasProblems && (
            <ol className={styles.list}>
              {analysis.map((item) => {
                const p = problem(item);
                if (!p) return null;
                return (
                  <li key={item.index} className={styles[p.kind]}>
                    <Icon name={p.kind === 'error' ? 'error' : 'warning'} size={16} />
                    <span className={styles.vin}>
                      {item.index + 1}. {item.normalized || '—'}
                    </span>
                    <span>{p.text}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
