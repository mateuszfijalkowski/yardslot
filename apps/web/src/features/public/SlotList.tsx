import type { SlotsResponse } from '@yardslot/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { OccupancyBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Alert, Skeleton } from '../../components/ui/Feedback';
import { pl } from '../../i18n/pl';
import { formatTime } from '../../lib/time';
import styles from './SlotList.module.scss';

interface SlotListProps {
  query: UseQueryResult<SlotsResponse>;
  timezone: string | undefined;
  onPick: (startAt: string) => void;
  /** Zaznaczony start (formularz rezerwacji). */
  selected?: string | null;
  /** Tylko starty z pasma klikniętego w kalendarzu (od–do włącznie, ISO). */
  band?: { from: string; to: string } | null;
}

/** Lista wolnych godzin startu jako przyciski – dostępna z klawiatury (alternatywa dla siatki kalendarza). */
export function SlotList({ query, timezone, onPick, selected, band }: SlotListProps) {
  if (query.isPending) {
    return (
      <div className={styles.grid} aria-busy="true">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} height="var(--touch)" />
        ))}
      </div>
    );
  }
  if (query.isError) return <Alert tone="danger" title={pl.errors.loadFailed} role="alert" />;

  const { level } = query.data;
  const slots = band
    ? query.data.slots.filter((s) => s.startAt >= band.from && s.startAt <= band.to)
    : query.data.slots;
  return (
    <div className={styles.wrap}>
      <div className={styles.summary}>
        <OccupancyBadge level={level} />
        <span>{pl.publicCalendar.slotsCount(slots.length)}</span>
      </div>
      {slots.length === 0 ? (
        <p className={styles.empty}>{pl.publicCalendar.noSlots}</p>
      ) : (
        <ul className={styles.grid}>
          {slots.map((slot) => {
            const time = formatTime(slot.startAt, timezone);
            const isSelected = selected === slot.startAt;
            return (
              <li key={slot.startAt}>
                <Button
                  variant={isSelected ? 'primary' : 'secondary'}
                  fullWidth
                  aria-label={pl.publicCalendar.slotLabel(time)}
                  aria-pressed={selected !== undefined ? isSelected : undefined}
                  onClick={() => onPick(slot.startAt)}
                >
                  {time}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
