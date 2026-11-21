import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { usePublicYard } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Alert, Card, EmptyState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import { formatRange } from '../../lib/time';
import styles from './ConfirmationPage.module.scss';
import { readConfirmation } from './confirmation-storage';

const t = pl.confirmation;

/** Kod QR jako SVG (data URI) – zawiera wyłącznie kod wjazdu, bez danych osobowych. */
function useQrCode(value: string | undefined): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!value) return;
    let cancelled = false;
    void QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(
      (svg) => {
        if (!cancelled) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [value]);
  return src;
}

export function ConfirmationPage() {
  const [data] = useState(readConfirmation);
  const yard = usePublicYard();
  const toast = useToast();
  const qr = useQrCode(data?.checkInCode);

  if (!data) {
    return (
      <EmptyState
        icon="document"
        title={t.missing}
        description={t.missingHint}
        action={<Link to="/">{pl.nav.home}</Link>}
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
      <PageHeader title={t.title} description={t.lead} />
      <Alert tone="success" role="status" title={`${t.reference}: ${data.referenceNumber}`}>
        <p>{t.nextSteps}</p>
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
              <dd>{data.companyName}</dd>
            </div>
            <div>
              <dt>{pl.appointment.fields.contact}</dt>
              <dd>{data.contactEmail}</dd>
            </div>
          </dl>
        </Card>

        <Card title={t.checkInCode} headingLevel={2}>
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
        </Card>
      </div>

      <p className={styles.more}>
        <Link to="/">{t.another}</Link>
      </p>
    </div>
  );
}
