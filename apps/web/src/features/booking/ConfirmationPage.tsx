import { Link, useParams } from 'react-router';
import { carrierIcsUrl, useCarrierAppointment, useYardInfo } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { Button, LinkButton } from '../../components/ui/Button';
import { Alert, Card, EmptyState, Skeleton } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/toast-context';
import { useQrCode } from '../../hooks/useQrCode';
import { pl } from '../../i18n/pl';
import { formatRange } from '../../lib/time';
import styles from './ConfirmationPage.module.scss';

const t = pl.confirmation;

/**
 * Komunikat po rezerwacji (W10): numer, status, termin, kod QR wjazdu i plik .ics. Dane z API
 * (awizacja własnej firmy) – odświeżenie strony ich nie gubi. Gdy plac wymaga zatwierdzenia,
 * kod pojawi się dopiero po decyzji dyspozytora.
 */
export function ConfirmationPage() {
  const { id = null } = useParams();
  const query = useCarrierAppointment(id);
  const yard = useYardInfo();
  const toast = useToast();
  const data = query.data;
  const confirmed = data?.status === 'CONFIRMED';
  const qr = useQrCode(confirmed ? data.checkInCode : null);

  if (query.isPending) return <Skeleton height="24rem" />;
  if (!data) {
    return (
      <EmptyState
        icon="document"
        title={t.missing}
        description={t.missingHint}
        action={<Link to="/przewoznik">{pl.nav.carrierPanel}</Link>}
      />
    );
  }

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(data.checkInCode);
      toast.show({ title: t.copied, tone: 'info' });
    } catch {
      // brak uprawnień do schowka – kod jest widoczny na stronie
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title={confirmed ? t.titleConfirmed : t.titlePending}
        description={confirmed ? t.leadConfirmed : t.leadPending}
      />
      <Alert
        tone={confirmed ? 'success' : 'info'}
        role="status"
        title={`${t.reference}: ${data.referenceNumber}`}
      >
        <p>{t.emailInfo(data.contactEmail)}</p>
      </Alert>

      <div className={styles.layout}>
        <Card title={t.reference} headingLevel={2}>
          <p className={styles.reference}>{data.referenceNumber}</p>
          <dl className={styles.dl}>
            <div>
              <dt>{pl.appointment.fields.status}</dt>
              <dd>
                <StatusBadge status={data.status} />
              </dd>
            </div>
            <div>
              <dt>{t.term}</dt>
              <dd>{formatRange(data.startAt, data.endAt, yard.data?.timezone)}</dd>
            </div>
            <div>
              <dt>{pl.appointment.fields.type}</dt>
              <dd>
                <Badge tone="neutral" icon={data.type === 'DELIVERY' ? 'delivery' : 'pickup'}>
                  {pl.appointmentType[data.type]}
                </Badge>
              </dd>
            </div>
            <div>
              <dt>{pl.appointment.fields.vehicles}</dt>
              <dd>{pl.format.vehicles(data.vehicleCount)}</dd>
            </div>
            <div>
              <dt>{pl.appointment.fields.company}</dt>
              <dd>{data.carrierCompany.name}</dd>
            </div>
            <div>
              <dt>{pl.appointment.fields.contact}</dt>
              <dd>{data.contactEmail}</dd>
            </div>
          </dl>
        </Card>

        <Card title={t.checkInCode} headingLevel={2}>
          {confirmed ? (
            <>
              <div className={styles.qrBox}>
                {qr ? (
                  <img
                    className={styles.qr}
                    src={qr}
                    alt={`${t.qrLabel}: ${data.checkInCode}`}
                    width={220}
                    height={220}
                  />
                ) : (
                  <div className={styles.qrPlaceholder} aria-hidden="true" />
                )}
                <p className={styles.code}>{data.checkInCode}</p>
                <p className={styles.muted}>{t.qrHint}</p>
              </div>
              <div className={styles.actions}>
                <Button iconStart="copy" onClick={() => void copyCode()}>
                  {t.copyCode}
                </Button>
                <Button iconStart="printer" onClick={() => window.print()}>
                  {t.print}
                </Button>
              </div>
            </>
          ) : (
            <p className={styles.muted}>{t.codePending}</p>
          )}
        </Card>
      </div>

      <Card title={t.openInPanel} headingLevel={2}>
        <p className={styles.muted}>{t.panelHint}</p>
        <div className={styles.manageActions}>
          <LinkButton to={`/przewoznik?awizacja=${data.id}`} variant="primary" iconStart="edit">
            {t.openInPanel}
          </LinkButton>
          <LinkButton href={carrierIcsUrl(data.id)} download iconStart="calendar">
            {t.addToCalendar}
          </LinkButton>
        </div>
      </Card>

      <p className={styles.more}>
        <Link to="/rezerwacja">{t.another}</Link>
      </p>
    </div>
  );
}
