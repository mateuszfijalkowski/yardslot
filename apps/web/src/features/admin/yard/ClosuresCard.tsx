import { closureRequestSchema, type YardResponse } from '@yardslot/shared';
import { useState } from 'react';
import { fieldIssues } from '../../../api/client';
import {
  useClosures,
  useCreateClosure,
  useDeleteClosure,
  useYardImpact,
} from '../../../api/queries';
import { Button, IconButton } from '../../../components/ui/Button';
import { Alert, Card } from '../../../components/ui/Feedback';
import { Field, Input } from '../../../components/ui/Field';
import { useToast } from '../../../components/ui/toast-context';
import { pl } from '../../../i18n/pl';
import { formatDateTime, localDateTimeToIso } from '../../../lib/time';
import styles from '../Admin.module.scss';

const t = pl.admin;

/** `YYYY-MM-DDTHH:mm` z pola datetime-local → ISO (czas lokalny placu). */
function toIso(value: string, tz: string): string | null {
  const [date, time] = value.split('T');
  return date && time ? localDateTimeToIso(date, time, tz) : null;
}

/** Blokady placu: lista nadchodzących, dodawanie z podglądem kolidujących awizacji, usuwanie. */
export function ClosuresCard({ yard }: { yard: YardResponse }) {
  const tz = yard.timezone;
  const [today] = useState(() => new Date().toISOString());
  const closures = useClosures(yard.id, today);
  const create = useCreateClosure();
  const remove = useDeleteClosure();
  const toast = useToast();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fromIso = from ? toIso(from, tz) : null;
  const toIsoValue = to ? toIso(to, tz) : null;
  const impact = useYardImpact(yard.id, fromIso, toIsoValue);

  const add = () => {
    const parsed = closureRequestSchema.safeParse({
      startsAt: fromIso ?? '',
      endsAt: toIsoValue ?? '',
      reason,
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    create.mutate(
      { yardId: yard.id, body: parsed.data },
      {
        onSuccess: () => {
          toast.show({ title: t.closureAdded, description: parsed.data.reason });
          setFrom('');
          setTo('');
          setReason('');
        },
        onError: (error) =>
          setErrors(Object.fromEntries(fieldIssues(error).map((i) => [i.path, i.message]))),
      },
    );
  };

  return (
    <Card title={t.closuresTitle} headingLevel={2}>
      <p className={styles.muted}>{t.closuresHint}</p>
      {closures.data && closures.data.length === 0 && <p>{t.noClosures}</p>}
      {closures.data && closures.data.length > 0 && (
        <ul className={styles.closures}>
          {closures.data.map((c) => (
            <li key={c.id}>
              <span>
                <strong>{c.reason}</strong>
                <span className={styles.muted}>
                  {formatDateTime(c.startsAt, tz)} – {formatDateTime(c.endsAt, tz)}
                </span>
              </span>
              <IconButton
                icon="trash"
                label={`${t.deleteClosure}: ${c.reason}`}
                loading={remove.isPending && remove.variables.id === c.id}
                onClick={() =>
                  remove.mutate(
                    { yardId: yard.id, id: c.id },
                    { onSuccess: () => toast.show({ title: t.closureDeleted }) },
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}

      <form
        className={styles.closureForm}
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        noValidate
      >
        <h3 className={styles.subTitle}>{t.addClosure}</h3>
        <div className={styles.grid2}>
          <Field label={t.closureFrom} error={errors['startsAt']} required>
            <Input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label={t.closureTo} error={errors['endsAt']} required>
            <Input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <Field label={t.closureReason} error={errors['reason']} required>
          <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {impact.data && (
          <Alert
            tone={impact.data.total > 0 ? 'warning' : 'success'}
            role="status"
            title={impact.data.total > 0 ? t.impact(impact.data.total) : t.impactNone}
          >
            {impact.data.total > 0 && (
              <ul className={styles.impactList}>
                {impact.data.items.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    <span className={styles.mono}>{a.referenceNumber}</span> ·{' '}
                    {formatDateTime(a.startAt, tz)} · {a.truckPlate}
                    {a.company && ` · ${a.company}`}
                  </li>
                ))}
              </ul>
            )}
          </Alert>
        )}
        <div className={styles.cardActions}>
          <Button type="submit" variant="primary" iconStart="plus" loading={create.isPending}>
            {t.addClosure}
          </Button>
        </div>
      </form>
    </Card>
  );
}
