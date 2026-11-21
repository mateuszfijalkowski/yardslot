import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { useSlots } from '../../api/queries';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Dialog';
import { Field, Input } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import { formatDateTime, localDate, todayLocal } from '../../lib/time';
import { SlotList } from '../public/SlotList';
import { VehicleCountStepper } from '../public/VehicleCountStepper';
import styles from './ManagePage.module.scss';

const t = pl.manage;

/**
 * Przełożenie (gość przez link, przewoźnik w panelu): dzień + liczba aut → wolne godziny startu
 * → potwierdzenie. Dostępność ostatecznie sprawdza serwer (409 + propozycje).
 */
export function RescheduleSection({
  appointment,
  timezone,
  maxVehicles,
  hint,
  save,
}: {
  appointment: { referenceNumber: string; startAt: string; vehicleCount: number };
  timezone: string;
  maxVehicles: number;
  /** Np. „potwierdzona wraca do weryfikacji” (gość) – przewoźnik zachowuje status. */
  hint: string;
  save: (body: { startAt: string; vehicleCount?: number }) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => localDate(appointment.startAt, timezone));
  const [vehicleCount, setVehicleCount] = useState(appointment.vehicleCount);
  const [picked, setPicked] = useState<string | null>(null);
  const slots = useSlots(open ? date : null, vehicleCount);
  const update = useMutation({ mutationFn: save });
  const toast = useToast();

  const confirm = () => {
    if (!picked) return;
    update.mutate(
      { startAt: picked, ...(vehicleCount !== appointment.vehicleCount && { vehicleCount }) },
      {
        onSuccess: () => {
          setPicked(null);
          setOpen(false);
          toast.show({ title: t.rescheduled, description: appointment.referenceNumber });
        },
        onError: (error) => {
          setPicked(null);
          toast.show({
            tone: 'danger',
            title: error.message,
            ...(error instanceof ApiError &&
              error.code === 'SLOT_UNAVAILABLE' && { description: pl.booking.conflictPick }),
          });
        },
      },
    );
  };

  if (!open) {
    return (
      <Button className={styles.sectionAction} iconStart="calendar" onClick={() => setOpen(true)}>
        {t.reschedule}
      </Button>
    );
  }

  return (
    <section className={styles.reschedule} aria-labelledby="reschedule-title">
      <h3 id="reschedule-title" className={styles.subTitle}>
        {t.rescheduleTitle}
      </h3>
      <p className={styles.muted}>{hint}</p>
      <div className={styles.rescheduleControls}>
        <Field label={t.pickDay}>
          <Input
            type="date"
            value={date}
            min={todayLocal(timezone)}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </Field>
        <VehicleCountStepper value={vehicleCount} max={maxVehicles} onChange={setVehicleCount} />
      </div>
      <SlotList query={slots} timezone={timezone} onPick={setPicked} selected={picked} />
      <div className={styles.sectionActions}>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {pl.appointment.actions.back}
        </Button>
      </div>
      <Modal
        open={picked !== null}
        onClose={() => setPicked(null)}
        size="sm"
        title={picked ? t.confirmReschedule(formatDateTime(picked, timezone)) : ''}
        description={hint}
        footer={
          <>
            <Button onClick={() => setPicked(null)}>{t.keep}</Button>
            <Button variant="primary" loading={update.isPending} onClick={confirm}>
              {t.reschedule}
            </Button>
          </>
        }
      />
    </section>
  );
}
