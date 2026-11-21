import {
  type AppointmentResponse,
  type SlotConflictDetails,
  splitVinText,
  type UpdateAppointmentRequest,
  updateAppointmentRequestSchema,
} from '@yardslot/shared';
import { useState } from 'react';
import { ApiError, fieldIssues } from '../../api/client';
import { useUpdateAppointment } from '../../api/queries';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Dialog';
import { Alert } from '../../components/ui/Feedback';
import { Field, Input, Textarea } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import { formatRange, formatTime, localDate, localDateTimeToIso } from '../../lib/time';
import styles from './AppointmentDrawer.module.scss';

const a = pl.appointment;
const b = pl.booking;

interface EditState {
  date: string;
  time: string;
  vehicleCount: string;
  documentNumber: string;
  truckPlate: string;
  trailerPlate: string;
  driverName: string;
  driverPhone: string;
  vinText: string;
  carrierNote: string;
}

function initial(appt: AppointmentResponse, tz: string | undefined): EditState {
  return {
    date: localDate(appt.startAt, tz),
    time: formatTime(appt.startAt, tz),
    vehicleCount: String(appt.vehicleCount),
    documentNumber: appt.documentNumber,
    truckPlate: appt.truckPlate,
    trailerPlate: appt.trailerPlate ?? '',
    driverName: appt.driverName ?? '',
    driverPhone: appt.driverPhone ?? '',
    vinText: appt.vins.join('\n'),
    carrierNote: appt.carrierNote ?? '',
  };
}

/** Tylko zmienione pola (PATCH); puste pole opcjonalne = wyczyszczenie (`null`). */
function diff(
  appt: AppointmentResponse,
  s: EditState,
  start: EditState,
  tz: string | undefined,
): UpdateAppointmentRequest {
  const body: UpdateAppointmentRequest = {};
  const nullable = (v: string) => (v.trim() === '' ? null : v.trim());
  if (s.date !== start.date || s.time !== start.time)
    body.startAt = localDateTimeToIso(s.date, s.time, tz);
  if (Number(s.vehicleCount) !== appt.vehicleCount) body.vehicleCount = Number(s.vehicleCount);
  if (s.documentNumber !== start.documentNumber) body.documentNumber = s.documentNumber;
  if (s.truckPlate !== start.truckPlate) body.truckPlate = s.truckPlate;
  if (s.trailerPlate !== start.trailerPlate) body.trailerPlate = nullable(s.trailerPlate);
  if (s.driverName !== start.driverName) body.driverName = nullable(s.driverName);
  if (s.driverPhone !== start.driverPhone) body.driverPhone = nullable(s.driverPhone);
  if (s.vinText !== start.vinText) body.vins = splitVinText(s.vinText);
  if (s.carrierNote !== start.carrierNote) body.carrierNote = nullable(s.carrierNote);
  return body;
}

export function EditAppointmentModal({
  appointment,
  timezone,
  onClose,
}: {
  appointment: AppointmentResponse;
  timezone: string | undefined;
  onClose: () => void;
}) {
  const [start] = useState(() => initial(appointment, timezone));
  const [state, setState] = useState(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState<{
    message: string;
    details: SlotConflictDetails;
  } | null>(null);
  const update = useUpdateAppointment();
  const toast = useToast();

  const set = (key: keyof EditState) => (e: { target: { value: string } }) =>
    setState((s) => ({ ...s, [key]: e.target.value }));

  const save = () => {
    const body = diff(appointment, state, start, timezone);
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    const parsed = updateAppointmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setConflict(null);
    update.mutate(
      { id: appointment.id, body },
      {
        onSuccess: () => {
          toast.show({ title: a.done.edit, description: appointment.referenceNumber });
          onClose();
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'SLOT_UNAVAILABLE') {
            setConflict({ message: error.message, details: error.details as SlotConflictDetails });
            return;
          }
          setErrors(
            Object.fromEntries(fieldIssues(error).map((i) => [i.path.split('.')[0]!, i.message])),
          );
        },
      },
    );
  };

  const pick = (iso: string) => {
    setState((s) => ({ ...s, date: localDate(iso, timezone), time: formatTime(iso, timezone) }));
    setConflict(null);
  };

  const generalError =
    update.isError && !conflict && fieldIssues(update.error).length === 0
      ? update.error.message
      : null;

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={a.editTitle}
      description={appointment.referenceNumber}
      footer={
        <>
          <Button onClick={onClose}>{a.actions.back}</Button>
          <Button variant="primary" iconStart="check" loading={update.isPending} onClick={save}>
            {a.actions.save}
          </Button>
        </>
      }
    >
      <div className={styles.editGrid}>
        {conflict && (
          <Alert tone="danger" role="alert" title={conflict.message} className={styles.wide}>
            {conflict.details.suggestions.length > 0 && (
              <div className={styles.suggestions}>
                {conflict.details.suggestions.map((s) => (
                  <Button
                    key={s.startAt}
                    size="sm"
                    variant="secondary"
                    onClick={() => pick(s.startAt)}
                  >
                    {formatRange(s.startAt, s.endAt, timezone)}
                  </Button>
                ))}
              </div>
            )}
          </Alert>
        )}
        {generalError && (
          <Alert tone="danger" role="alert" title={generalError} className={styles.wide} />
        )}
        <Field label={b.date} error={errors['startAt']} required>
          <Input type="date" value={state.date} onChange={set('date')} />
        </Field>
        <Field label={a.time} required>
          <Input type="time" step={300} value={state.time} onChange={set('time')} />
        </Field>
        <Field label={a.fields.vehicles} error={errors['vehicleCount']} required>
          <Input
            type="number"
            min={1}
            max={50}
            value={state.vehicleCount}
            onChange={set('vehicleCount')}
          />
        </Field>
        <Field label={b.documentNumber} error={errors['documentNumber']} required>
          <Input value={state.documentNumber} onChange={set('documentNumber')} />
        </Field>
        <Field label={b.truckPlate} error={errors['truckPlate']} required>
          <Input mono value={state.truckPlate} onChange={set('truckPlate')} />
        </Field>
        <Field label={b.trailerPlate} error={errors['trailerPlate']} optional>
          <Input mono value={state.trailerPlate} onChange={set('trailerPlate')} />
        </Field>
        <Field label={b.driverName} error={errors['driverName']} optional>
          <Input value={state.driverName} onChange={set('driverName')} />
        </Field>
        <Field label={b.driverPhone} error={errors['driverPhone']} optional>
          <Input type="tel" value={state.driverPhone} onChange={set('driverPhone')} />
        </Field>
        <Field
          label={b.vins}
          error={errors['vins']}
          hint={b.vinsHintDelivery}
          className={styles.wide}
        >
          <Textarea mono value={state.vinText} onChange={set('vinText')} rows={4} />
        </Field>
        <Field label={b.carrierNote} error={errors['carrierNote']} optional className={styles.wide}>
          <Textarea value={state.carrierNote} onChange={set('carrierNote')} rows={2} />
        </Field>
      </div>
    </Modal>
  );
}
