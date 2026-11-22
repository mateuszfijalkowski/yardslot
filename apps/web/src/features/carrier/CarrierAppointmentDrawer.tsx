import { useState } from 'react';
import {
  carrierIcsUrl,
  useCancelCarrierAppointment,
  useCarrierAppointment,
  useYardInfo,
  useUpdateCarrierAppointment,
} from '../../api/queries';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { Button, LinkButton } from '../../components/ui/Button';
import { Drawer, Modal } from '../../components/ui/Dialog';
import { Alert, Skeleton } from '../../components/ui/Feedback';
import { Field, Textarea } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import { useNow } from '../../hooks/useNow';
import { useQrCode } from '../../hooks/useQrCode';
import { pl } from '../../i18n/pl';
import { formatRange } from '../../lib/time';
import styles from '../dispatcher/AppointmentDrawer.module.scss';
import { DetailsForm } from './DetailsForm';
import { RescheduleSection } from './RescheduleSection';
import selfStyles from './SelfService.module.scss';

const t = pl.carrierPanel;
const f = pl.appointment.fields;
const OPEN = new Set(['PENDING_VERIFICATION', 'CONFIRMED']);

/**
 * Szczegóły awizacji przewoźnika: dane, kod QR, uzupełnienie VIN-ów i kierowcy, przełożenie
 * i anulowanie do terminu zmian (`cancellationCutoffHours`). Ostatecznie decyduje serwer.
 */
export function CarrierAppointmentDrawer({
  id,
  onClose,
}: {
  id: string | null;
  onClose: () => void;
}) {
  const query = useCarrierAppointment(id);
  const yard = useYardInfo();
  const update = useUpdateCarrierAppointment();
  const cancel = useCancelCarrierAppointment();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const a = query.data;
  const now = useNow();
  const qr = useQrCode(a?.status === 'CONFIRMED' ? a.checkInCode : null);
  const tz = yard.data?.timezone ?? 'Europe/Warsaw';

  const open = a ? OPEN.has(a.status) : false;
  const cutoffHours = yard.data?.cancellationCutoffHours ?? 0;
  const beforeCutoff = a ? now <= Date.parse(a.startAt) - cutoffHours * 3_600_000 : false;

  const doCancel = () => {
    if (!a) return;
    cancel.mutate(
      { id: a.id, ...(reason.trim() && { reason: reason.trim() }) },
      {
        onSuccess: () => {
          setConfirming(false);
          setReason('');
          toast.show({ title: t.cancelled, description: a.referenceNumber });
        },
      },
    );
  };

  return (
    <Drawer
      open={id !== null}
      onClose={onClose}
      title={a ? a.referenceNumber : t.detailsTitle}
      description={a ? formatRange(a.startAt, a.endAt, tz) : undefined}
    >
      {query.isPending && id !== null && <Skeleton height="320px" />}
      {query.isError && <Alert tone="danger" role="alert" title={query.error.message} />}
      {a && (
        <div className={styles.stack}>
          <div className={selfStyles.badges}>
            <StatusBadge status={a.status} />
            <Badge tone="neutral" icon={a.type === 'DELIVERY' ? 'delivery' : 'pickup'}>
              {pl.appointmentType[a.type]}
            </Badge>
          </div>
          {!open && <Alert tone="neutral" title={t.closed} />}
          {open && !beforeCutoff && <Alert tone="warning" title={t.cutoffPassed} />}

          <dl className={styles.dl}>
            <div>
              <dt>{f.vehicles}</dt>
              <dd>{pl.format.vehicles(a.vehicleCount)}</dd>
            </div>
            <div>
              <dt>{f.document}</dt>
              <dd>{a.documentNumber}</dd>
            </div>
            <div>
              <dt>{f.truck}</dt>
              <dd>{a.trailerPlate ? `${a.truckPlate} / ${a.trailerPlate}` : a.truckPlate}</dd>
            </div>
            <div>
              <dt>{f.driver}</dt>
              <dd>{[a.driverName, a.driverPhone].filter(Boolean).join(', ') || '—'}</dd>
            </div>
          </dl>

          {a.status === 'CONFIRMED' && (
            <div className={selfStyles.qrBox}>
              {qr && (
                <img
                  className={selfStyles.qr}
                  src={qr}
                  alt={`${pl.confirmation.qrLabel}: ${a.checkInCode}`}
                  width={200}
                  height={200}
                />
              )}
              <p className={selfStyles.code}>{a.checkInCode}</p>
              <LinkButton href={carrierIcsUrl(a.id)} download size="sm" iconStart="calendar">
                {t.addToCalendar}
              </LinkButton>
            </div>
          )}

          {open && beforeCutoff && (
            <RescheduleSection
              appointment={a}
              timezone={tz}
              maxVehicles={yard.data?.maxVehiclesPerAppointment ?? 10}
              hint={t.rescheduleHint}
              save={(body) => update.mutateAsync({ id: a.id, body })}
            />
          )}

          {open && (
            <section aria-labelledby="carrier-details-title">
              <h3 id="carrier-details-title" className={selfStyles.subTitle}>
                {t.editDetails}
              </h3>
              <DetailsForm
                key={a.updatedAt}
                appointment={a}
                save={(body) => update.mutateAsync({ id: a.id, body })}
              />
            </section>
          )}

          {open && beforeCutoff && (
            <Button variant="danger" iconStart="ban" onClick={() => setConfirming(true)}>
              {t.cancel}
            </Button>
          )}
        </div>
      )}

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        size="sm"
        title={t.cancelConfirm}
        description={pl.selfService.cancelHint}
        footer={
          <>
            <Button onClick={() => setConfirming(false)}>{pl.selfService.keep}</Button>
            <Button variant="danger" loading={cancel.isPending} onClick={doCancel}>
              {t.cancel}
            </Button>
          </>
        }
      >
        {cancel.isError && <Alert tone="danger" role="alert" title={cancel.error.message} />}
        <Field label={t.cancelReason} optional>
          <Textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>
    </Drawer>
  );
}
