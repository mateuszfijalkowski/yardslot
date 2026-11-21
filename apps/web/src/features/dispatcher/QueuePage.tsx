import { useState } from 'react';
import { useAppointmentAction, useAppointmentList, usePublicYard } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Dialog';
import { Alert, EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Field, Textarea } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import { formatDateShort, formatTime } from '../../lib/time';
import { useOpenAppointment } from './panel-state';
import styles from './Panel.module.scss';

const t = pl.dispatcher;
const a = pl.appointment;

/** Kolejka zgłoszeń gości do weryfikacji – od najbliższego terminu; szybkie zatwierdzenie/odrzucenie. */
export function QueuePage() {
  const yard = usePublicYard();
  const tz = yard.data?.timezone;
  const toast = useToast();
  const { open } = useOpenAppointment();
  const action = useAppointmentAction();
  const [rejecting, setRejecting] = useState<{ id: string; ref: string } | null>(null);
  const [reason, setReason] = useState('');
  const list = useAppointmentList({
    status: ['PENDING_VERIFICATION'],
    sort: 'startAt',
    order: 'asc',
    page: 1,
    pageSize: 50,
  });

  const approve = (id: string, ref: string) =>
    action.mutate(
      { id, action: 'approve' },
      {
        onSuccess: () => toast.show({ title: a.done.approve, description: ref }),
        onError: (error) => toast.show({ tone: 'danger', title: error.message }),
      },
    );

  const reject = () => {
    if (!rejecting) return;
    action.mutate(
      { id: rejecting.id, action: 'reject', reason: reason.trim() },
      {
        onSuccess: () => {
          toast.show({ title: a.done.reject, description: rejecting.ref });
          setRejecting(null);
          setReason('');
        },
        onError: (error) => toast.show({ tone: 'danger', title: error.message }),
      },
    );
  };

  return (
    <>
      <PageHeader title={t.queueTitle} />
      {list.isError && <Alert tone="danger" role="alert" title={list.error.message} />}
      {list.isPending && (
        <div className={styles.queue}>
          <Skeleton height="160px" />
          <Skeleton height="160px" />
        </div>
      )}
      {list.data && list.data.items.length === 0 && (
        <EmptyState icon="checkCircle" title={t.queueEmpty} description={t.queueEmptyHint} />
      )}
      {list.data && list.data.items.length > 0 && (
        <ul className={styles.queue}>
          {list.data.items.map((item) => (
            <li key={item.id} className={styles.queueCard}>
              <div className={styles.queueHead}>
                <p className={styles.queueTime}>
                  {formatDateShort(item.startAt, tz)}, {formatTime(item.startAt, tz)}
                </p>
                <span className={styles.ref}>{item.referenceNumber}</span>
              </div>
              <div className={styles.queueMeta}>
                <Badge tone="neutral" icon={item.type === 'DELIVERY' ? 'delivery' : 'pickup'}>
                  {pl.appointmentType[item.type]}
                </Badge>
                <span>{pl.format.vehicles(item.vehicleCount)}</span>
                <span className={styles.ref}>{item.truckPlate}</span>
                <span>{item.companyName ?? item.carrierCompany?.name}</span>
              </div>
              <div className={styles.queueActions}>
                <Button
                  variant="primary"
                  iconStart="check"
                  loading={
                    action.isPending &&
                    action.variables.id === item.id &&
                    action.variables.action === 'approve'
                  }
                  onClick={() => approve(item.id, item.referenceNumber)}
                >
                  {a.actions.approve}
                </Button>
                <Button
                  variant="danger"
                  iconStart="xCircle"
                  onClick={() => setRejecting({ id: item.id, ref: item.referenceNumber })}
                >
                  {a.actions.reject}
                </Button>
                <Button variant="ghost" iconStart="document" onClick={() => open(item.id)}>
                  {a.details}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={rejecting !== null}
        onClose={() => {
          setRejecting(null);
          setReason('');
        }}
        title={a.reasonTitle.reject}
        description={rejecting?.ref}
        footer={
          <>
            <Button onClick={() => setRejecting(null)}>{a.actions.back}</Button>
            <Button
              variant="danger"
              disabled={!reason.trim()}
              loading={action.isPending}
              onClick={reject}
            >
              {a.actions.reject}
            </Button>
          </>
        }
      >
        <Field label={a.reason} hint={a.reasonHint} required>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        </Field>
      </Modal>
    </>
  );
}
