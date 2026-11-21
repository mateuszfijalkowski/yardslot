import {
  type OperatingHoursDay,
  updateOperatingHoursRequestSchema,
  type YardResponse,
} from '@yardslot/shared';
import { useState } from 'react';
import { useUpdateOperatingHours } from '../../../api/queries';
import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Choice';
import { Alert, Card } from '../../../components/ui/Feedback';
import { Input } from '../../../components/ui/Field';
import { useToast } from '../../../components/ui/toast-context';
import { pl } from '../../../i18n/pl';
import styles from '../Admin.module.scss';

const t = pl.admin;
const DAY_NAMES = pl.publicCalendar.weekdaysShort;

/** Godziny pracy na cały tydzień – jedno okno na dzień (decyzja z E1). */
export function HoursCard({ yard }: { yard: YardResponse }) {
  const [days, setDays] = useState<OperatingHoursDay[]>(() =>
    [...yard.operatingHours].sort((a, b) => a.weekday - b.weekday),
  );
  const [error, setError] = useState<string | null>(null);
  const update = useUpdateOperatingHours();
  const toast = useToast();

  const patch = (weekday: number, change: Partial<OperatingHoursDay>) =>
    setDays((list) => list.map((d) => (d.weekday === weekday ? { ...d, ...change } : d)));

  const save = () => {
    const body = {
      days: days.map((d) =>
        d.isClosed ? { weekday: d.weekday, isClosed: true, opensAt: null, closesAt: null } : d,
      ),
    };
    const parsed = updateOperatingHoursRequestSchema.safeParse(body);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? pl.errors.generic);
      return;
    }
    setError(null);
    update.mutate(
      { yardId: yard.id, body: parsed.data },
      {
        onSuccess: () => toast.show({ title: t.hoursSaved }),
        onError: (e) => setError(e.message),
      },
    );
  };

  return (
    <Card title={t.hoursTitle} headingLevel={2}>
      <p className={styles.muted}>{t.hoursHint}</p>
      {error && <Alert tone="danger" role="alert" title={error} />}
      <table className={styles.hoursTable}>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">{pl.publicCalendar.hours}</span>
            </th>
            <th scope="col">{t.opensAt}</th>
            <th scope="col">{t.closesAt}</th>
            <th scope="col">{t.closedDay}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.weekday}>
              <th scope="row">{DAY_NAMES[d.weekday - 1]}</th>
              <td>
                <Input
                  type="time"
                  step={300}
                  aria-label={`${t.opensAt} – ${DAY_NAMES[d.weekday - 1]}`}
                  value={d.opensAt ?? ''}
                  disabled={d.isClosed}
                  onChange={(e) => patch(d.weekday, { opensAt: e.target.value || null })}
                />
              </td>
              <td>
                <Input
                  type="time"
                  step={300}
                  aria-label={`${t.closesAt} – ${DAY_NAMES[d.weekday - 1]}`}
                  value={d.closesAt ?? ''}
                  disabled={d.isClosed}
                  onChange={(e) => patch(d.weekday, { closesAt: e.target.value || null })}
                />
              </td>
              <td>
                <Checkbox
                  label={
                    <span className="visually-hidden">{`${t.closedDay} – ${DAY_NAMES[d.weekday - 1]}`}</span>
                  }
                  checked={d.isClosed}
                  onChange={(e) =>
                    patch(
                      d.weekday,
                      e.target.checked
                        ? { isClosed: true }
                        : {
                            isClosed: false,
                            opensAt: d.opensAt ?? '06:00',
                            closesAt: d.closesAt ?? '22:00',
                          },
                    )
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={styles.cardActions}>
        <Button variant="primary" loading={update.isPending} onClick={save}>
          {t.saveHours}
        </Button>
      </div>
    </Card>
  );
}
