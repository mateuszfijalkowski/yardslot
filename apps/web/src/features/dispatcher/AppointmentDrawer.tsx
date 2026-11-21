import type { AppointmentResponse } from '@yardslot/shared';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import {
  type StatusAction,
  useAddNote,
  useAppointment,
  useAppointmentAction,
  useAppointmentHistory,
  useAppointmentNotes,
  useMe,
  usePublicYard,
} from '../../api/queries';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { Button, type ButtonVariant } from '../../components/ui/Button';
import { Drawer, Modal } from '../../components/ui/Dialog';
import { Alert, Skeleton } from '../../components/ui/Feedback';
import { Field, Textarea } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import type { IconName } from '../../components/icons/names';
import { pl } from '../../i18n/pl';
import { formatDateTime, formatRange } from '../../lib/time';
import styles from './AppointmentDrawer.module.scss';
import { EditAppointmentModal } from './EditAppointmentModal';
import { availableActions, canRemoveVehicle, type DrawerAction } from './panel-state';
import { RemoveVehicleModal } from './RemoveVehicleModal';

const a = pl.appointment;

const ACTION_UI: Record<DrawerAction, { label: string; icon: IconName; variant: ButtonVariant }> = {
  approve: { label: a.actions.approve, icon: 'check', variant: 'primary' },
  reject: { label: a.actions.reject, icon: 'xCircle', variant: 'danger' },
  cancel: { label: a.actions.cancel, icon: 'ban', variant: 'secondary' },
  edit: { label: a.actions.edit, icon: 'edit', variant: 'secondary' },
  'check-in': { label: a.actions.checkIn, icon: 'barrier', variant: 'primary' },
  'check-out': { label: a.actions.checkOut, icon: 'flag', variant: 'primary' },
  'no-show': { label: a.actions.noShow, icon: 'clockX', variant: 'secondary' },
};

interface AppointmentDrawerProps {
  id: string | null;
  onClose: () => void;
}

/** Szczegóły awizacji: dane, akcje (wg statusu i roli), notatki wewnętrzne, historia zmian. */
export function AppointmentDrawer({ id, onClose }: AppointmentDrawerProps) {
  const appointment = useAppointment(id);
  const data = appointment.data;
  return (
    <Drawer
      open={id !== null}
      onClose={onClose}
      title={data ? data.referenceNumber : a.details}
      description={
        data
          ? `${pl.appointmentType[data.type]} · ${pl.format.vehicles(data.vehicleCount)}`
          : undefined
      }
    >
      {appointment.isPending && id && (
        <div className={styles.stack}>
          <Skeleton height="2rem" width="40%" />
          <Skeleton height="10rem" />
        </div>
      )}
      {appointment.isError && (
        <Alert tone="danger" role="alert" title={appointment.error.message} />
      )}
      {data && <DrawerContent appointment={data} />}
    </Drawer>
  );
}

function DrawerContent({ appointment }: { appointment: AppointmentResponse }) {
  const { data: user } = useMe();
  const yard = usePublicYard();
  const tz = yard.data?.timezone;
  const toast = useToast();
  const action = useAppointmentAction();
  const [reasonFor, setReasonFor] = useState<'reject' | 'cancel' | null>(null);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const actions = user ? availableActions(appointment.status, user.role) : [];

  const run = (kind: StatusAction, reason?: string) => {
    action.mutate(
      { id: appointment.id, action: kind, ...(reason !== undefined && { reason }) },
      {
        onSuccess: () => {
          toast.show({ title: a.done[kind], description: appointment.referenceNumber });
          setReasonFor(null);
        },
        onError: (error) => {
          toast.show({ tone: 'danger', title: error.message });
        },
      },
    );
  };

  const onAction = (kind: DrawerAction) => {
    if (kind === 'edit') setEditing(true);
    else if (kind === 'reject' || kind === 'cancel') setReasonFor(kind);
    else run(kind);
  };

  const f = a.fields;
  const rows: [string, React.ReactNode][] = [
    [f.status, <StatusBadge key="s" status={appointment.status} />],
    [f.term, formatRange(appointment.startAt, appointment.endAt, tz)],
    [
      f.type,
      <Badge key="t" tone="neutral" icon={appointment.type === 'DELIVERY' ? 'delivery' : 'pickup'}>
        {pl.appointmentType[appointment.type]}
      </Badge>,
    ],
    [f.vehicles, pl.format.vehicles(appointment.vehicleCount)],
    [f.document, appointment.documentNumber],
    [
      f.vins,
      appointment.vins.length ? (
        <ul key="v" className={styles.vins}>
          {appointment.vins.map((vin) => (
            <li key={vin}>{vin}</li>
          ))}
        </ul>
      ) : (
        f.noVins
      ),
    ],
    [
      f.truck,
      <span key="p" className={styles.mono}>
        {appointment.truckPlate}
      </span>,
    ],
    [
      f.trailer,
      appointment.trailerPlate ? (
        <span key="tp" className={styles.mono}>
          {appointment.trailerPlate}
        </span>
      ) : (
        '—'
      ),
    ],
    [f.driver, [appointment.driverName, appointment.driverPhone].filter(Boolean).join(', ') || '—'],
    [f.company, appointment.carrierCompany?.name ?? appointment.companyName ?? '—'],
    [f.contact, `${appointment.contactName}, ${appointment.contactEmail}`],
    [
      f.checkInCode,
      <span key="c" className={styles.mono}>
        {appointment.checkInCode}
      </span>,
    ],
  ];
  if (appointment.carrierNote) rows.push([f.carrierNote, appointment.carrierNote]);
  if (appointment.checkedInAt) {
    rows.push([
      f.checkedInAt,
      <span key="ci">
        {formatDateTime(appointment.checkedInAt, tz)}{' '}
        {appointment.arrivedLate && (
          <Badge tone="warning" icon="clock">
            {f.arrivedLate}
          </Badge>
        )}
      </span>,
    ]);
  }
  if (appointment.completedAt)
    rows.push([f.completedAt, formatDateTime(appointment.completedAt, tz)]);

  return (
    <div className={styles.stack}>
      {actions.length > 0 && (
        <div className={styles.actions}>
          {actions.map((kind) => {
            const ui = ACTION_UI[kind];
            return (
              <Button
                key={kind}
                variant={ui.variant}
                iconStart={ui.icon}
                loading={action.isPending && action.variables.action === kind}
                onClick={() => onAction(kind)}
              >
                {ui.label}
              </Button>
            );
          })}
          {canRemoveVehicle(appointment) && (
            <Button iconStart="car" onClick={() => setRemoving(true)}>
              {pl.removeVehicle.action}
            </Button>
          )}
        </div>
      )}

      <section aria-labelledby="details-title">
        <h3 id="details-title" className={styles.sectionTitle}>
          {a.details}
        </h3>
        <dl className={styles.dl}>
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <NotesSection appointmentId={appointment.id} timezone={tz} />
      <HistorySection appointmentId={appointment.id} timezone={tz} />

      <ReasonModal
        kind={reasonFor}
        referenceNumber={appointment.referenceNumber}
        pending={action.isPending}
        error={action.isError ? action.error : null}
        onClose={() => setReasonFor(null)}
        onConfirm={(reason) => reasonFor && run(reasonFor, reason)}
      />
      <RemoveVehicleModal
        appointment={appointment}
        open={removing}
        onClose={() => setRemoving(false)}
      />
      {editing && (
        <EditAppointmentModal
          appointment={appointment}
          timezone={tz}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

function ReasonModal({
  kind,
  referenceNumber,
  pending,
  error,
  onClose,
  onConfirm,
}: {
  kind: 'reject' | 'cancel' | null;
  referenceNumber: string;
  pending: boolean;
  error: Error | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const empty = reason.trim().length === 0;
  return (
    <Modal
      open={kind !== null}
      onClose={() => {
        setReason('');
        onClose();
      }}
      title={kind ? a.reasonTitle[kind] : ''}
      description={referenceNumber}
      footer={
        <>
          <Button onClick={onClose}>{a.actions.back}</Button>
          <Button
            variant="danger"
            disabled={empty}
            loading={pending}
            onClick={() => onConfirm(reason.trim())}
          >
            {kind ? ACTION_UI[kind].label : ''}
          </Button>
        </>
      }
    >
      {error instanceof ApiError && <Alert tone="danger" role="alert" title={error.message} />}
      <Field label={a.reason} hint={a.reasonHint} required>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      </Field>
    </Modal>
  );
}

function NotesSection({
  appointmentId,
  timezone,
}: {
  appointmentId: string;
  timezone: string | undefined;
}) {
  const notes = useAppointmentNotes(appointmentId);
  const add = useAddNote();
  const toast = useToast();
  const [body, setBody] = useState('');
  return (
    <section aria-labelledby="notes-title">
      <h3 id="notes-title" className={styles.sectionTitle}>
        {a.notes}
      </h3>
      {notes.data && notes.data.length === 0 && <p className={styles.muted}>{a.noNotes}</p>}
      <ul className={styles.timeline}>
        {notes.data?.map((note) => (
          <li key={note.id}>
            <p className={styles.meta}>
              {note.author.firstName} {note.author.lastName} ·{' '}
              {formatDateTime(note.createdAt, timezone)}
            </p>
            <p>{note.body}</p>
          </li>
        ))}
      </ul>
      <form
        className={styles.noteForm}
        onSubmit={(e) => {
          e.preventDefault();
          if (!body.trim()) return;
          add.mutate(
            { id: appointmentId, body: body.trim() },
            {
              onSuccess: () => {
                setBody('');
                toast.show({ title: a.noteAdded, tone: 'info' });
              },
              onError: (error) => toast.show({ tone: 'danger', title: error.message }),
            },
          );
        }}
      >
        <Field label={a.addNote}>
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={a.notePlaceholder}
            maxLength={2000}
            rows={2}
          />
        </Field>
        <Button type="submit" iconStart="plus" loading={add.isPending} disabled={!body.trim()}>
          {a.addNote}
        </Button>
      </form>
    </section>
  );
}

function HistorySection({
  appointmentId,
  timezone,
}: {
  appointmentId: string;
  timezone: string | undefined;
}) {
  const history = useAppointmentHistory(appointmentId);
  return (
    <section aria-labelledby="history-title">
      <h3 id="history-title" className={styles.sectionTitle}>
        {a.history}
      </h3>
      <ol className={styles.timeline}>
        {history.data?.map((event) => (
          <li key={event.id}>
            <p className={styles.meta}>
              {formatDateTime(event.createdAt, timezone)} ·{' '}
              {event.actor
                ? `${event.actor.firstName} ${event.actor.lastName}`
                : pl.actorType[event.actorType]}
            </p>
            <p className={styles.eventLine}>
              <strong>{pl.historyAction[event.action]}</strong>
              {event.toStatus && event.fromStatus !== event.toStatus && (
                <StatusBadge status={event.toStatus} />
              )}
            </p>
            {event.reason && <p className={styles.reason}>„{event.reason}”</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
