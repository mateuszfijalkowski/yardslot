import type { ManageAppointmentResponse } from '@yardslot/shared';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { useSlots, useUpdateManagedAppointment } from '../../api/queries';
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

/** Przełożenie przez gościa: dzień + liczba aut → wolne godziny startu → potwierdzenie. */
export function RescheduleSection({
  token,
  appointment,
}: {
  token: string;
  appointment: ManageAppointmentResponse;
}) {
  const tz = appointment.yard.timezone;
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => localDate(appointment.startAt, tz));
  const [vehicleCount, setVehicleCount] = useState(appointment.vehicleCount);
  const [picked, setPicked] = useState<string | null>(null);
  const slots = useSlots(open ? date : null, vehicleCount);
  const update = useUpdateManagedAppointment(token);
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
      <p className={styles.muted}>{t.rescheduleHint}</p>
      <div className={styles.rescheduleControls}>
        <Field label={t.pickDay}>
          <Input
            type="date"
            value={date}
            min={todayLocal(tz)}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </Field>
        <VehicleCountStepper
          value={vehicleCount}
          max={appointment.yard.maxVehiclesPerAppointment}
          onChange={setVehicleCount}
        />
      </div>
      <SlotList query={slots} timezone={tz} onPick={setPicked} selected={picked} />
      <div className={styles.sectionActions}>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {pl.appointment.actions.back}
        </Button>
      </div>
      <Modal
        open={picked !== null}
        onClose={() => setPicked(null)}
        size="sm"
        title={picked ? t.confirmReschedule(formatDateTime(picked, tz)) : ''}
        description={appointment.status === 'CONFIRMED' ? t.rescheduleHint : undefined}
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
