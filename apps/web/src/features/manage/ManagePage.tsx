import type { ManageAppointmentResponse } from '@yardslot/shared';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { useManageAppointment, useUpdateManagedAppointment } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { Alert, Card, Skeleton } from '../../components/ui/Feedback';
import { pl } from '../../i18n/pl';
import { formatDateTime, formatRange } from '../../lib/time';
import { CancelSection } from './CancelSection';
import { CheckInCodeCard } from './CheckInCodeCard';
import { DetailsForm } from './DetailsForm';
import styles from './ManagePage.module.scss';
import { RescheduleSection } from './RescheduleSection';

const t = pl.manage;
const f = pl.appointment.fields;

/**
 * Zarządzanie awizacją przez link z maila (gość bez konta): podgląd, kod QR i .ics, uzupełnienie
 * VIN-ów i kierowcy, przełożenie i anulowanie – w granicach uprawnień zwróconych przez API.
 */
export function ManagePage() {
  const { token = '' } = useParams();
  const query = useManageAppointment(token);
  const update = useUpdateManagedAppointment(token);

  if (query.isPending) {
    return (
      <div className={styles.page} aria-busy="true">
        <Skeleton height="96px" />
        <Skeleton height="320px" />
      </div>
    );
  }
  if (query.isError) {
    const status = query.error instanceof ApiError ? query.error.status : 0;
    if (status === 404 || status === 410) {
      // Strona błędu też ma nagłówek h1 (czytniki ekranu, porządek dokumentu).
      return (
        <div className={styles.page}>
          <PageHeader
            title={status === 410 ? t.expiredTitle : t.notFoundTitle}
            description={status === 410 ? t.expired : t.notFound}
          />
          <p>
            <Link to="/">{pl.nav.home}</Link>
          </p>
        </div>
      );
    }
    return <Alert tone="danger" role="alert" title={query.error.message} />;
  }

  const a = query.data;
  const open = a.permissions.canEditDetails;
  const tz = a.yard.timezone;

  return (
    <div className={styles.page}>
      <PageHeader title={t.title} description={t.lead} />

      <section className={styles.summary} aria-label={pl.confirmation.reference}>
        <p className={styles.reference}>{a.referenceNumber}</p>
        <div className={styles.badges}>
          <StatusBadge status={a.status} />
          <Badge tone="neutral" icon={a.type === 'DELIVERY' ? 'delivery' : 'pickup'}>
            {pl.appointmentType[a.type]}
          </Badge>
        </div>
      </section>

      <PermissionNotice appointment={a} />

      <div className={styles.layout}>
        <div className={styles.main}>
          <Card title={t.termTitle} headingLevel={2}>
            <dl className={styles.dl}>
              <div>
                <dt>{f.term}</dt>
                <dd className={styles.term}>{formatRange(a.startAt, a.endAt, tz)}</dd>
              </div>
              <div>
                <dt>{f.vehicles}</dt>
                <dd>{pl.format.vehicles(a.vehicleCount)}</dd>
              </div>
              <div>
                <dt>{f.document}</dt>
                <dd className={styles.mono}>{a.documentNumber}</dd>
              </div>
              <div>
                <dt>{t.yard}</dt>
                <dd>
                  {a.yard.name}, {a.yard.address}
                </dd>
              </div>
            </dl>
            {a.permissions.canReschedule && (
              <RescheduleSection
                appointment={a}
                timezone={tz}
                maxVehicles={a.yard.maxVehiclesPerAppointment}
                hint={t.rescheduleHint}
                save={(body) => update.mutateAsync(body)}
              />
            )}
          </Card>

          <Card title={t.detailsTitle} headingLevel={2}>
            {open ? (
              <DetailsForm appointment={a} save={(body) => update.mutateAsync(body)} />
            ) : (
              <dl className={styles.dl}>
                <div>
                  <dt>{f.vins}</dt>
                  <dd className={styles.mono}>{a.vins.length ? a.vins.join(', ') : f.noVins}</dd>
                </div>
                <div>
                  <dt>{f.truck}</dt>
                  <dd className={styles.mono}>
                    {a.trailerPlate ? `${a.truckPlate} / ${a.trailerPlate}` : a.truckPlate}
                  </dd>
                </div>
                <div>
                  <dt>{f.driver}</dt>
                  <dd>{[a.driverName, a.driverPhone].filter(Boolean).join(', ') || '—'}</dd>
                </div>
              </dl>
            )}
          </Card>
        </div>

        <aside className={styles.side}>
          <CheckInCodeCard token={token} appointment={a} />
          {a.permissions.canCancel && <CancelSection token={token} />}
        </aside>
      </div>
    </div>
  );
}

function PermissionNotice({ appointment: a }: { appointment: ManageAppointmentResponse }) {
  if (!a.permissions.canEditDetails) {
    return <Alert tone="neutral" title={t.closed} />;
  }
  if (!a.permissions.canReschedule) {
    return <Alert tone="warning" title={t.cutoffPassed} />;
  }
  return <Alert tone="info" title={t.cutoff(formatDateTime(a.changeCutoffAt, a.yard.timezone))} />;
}
