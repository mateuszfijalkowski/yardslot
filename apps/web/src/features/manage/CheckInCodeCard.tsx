import type { ManageAppointmentResponse } from '@yardslot/shared';
import { manageIcsUrl } from '../../api/queries';
import { LinkButton } from '../../components/ui/Button';
import { Card } from '../../components/ui/Feedback';
import { useQrCode } from '../../hooks/useQrCode';
import { pl } from '../../i18n/pl';
import styles from './ManagePage.module.scss';

/** Kod wjazdu (QR + tekst) po potwierdzeniu i plik .ics do kalendarza. */
export function CheckInCodeCard({
  token,
  appointment,
}: {
  token: string;
  appointment: ManageAppointmentResponse;
}) {
  const qr = useQrCode(appointment.checkInCode);
  const showIcs = appointment.status !== 'REJECTED';

  return (
    <Card title={pl.manage.codeTitle} headingLevel={2}>
      {appointment.checkInCode ? (
        <div className={styles.qrBox}>
          {qr ? (
            <img
              className={styles.qr}
              src={qr}
              alt={`${pl.confirmation.qrLabel}: ${appointment.checkInCode}`}
              width={200}
              height={200}
            />
          ) : (
            <div className={styles.qr} aria-hidden="true" />
          )}
          <p className={styles.code}>{appointment.checkInCode}</p>
          <p className={styles.muted}>{pl.confirmation.qrHint}</p>
        </div>
      ) : (
        <p className={styles.muted}>{pl.manage.codePending}</p>
      )}
      {showIcs && (
        <LinkButton
          className={styles.icsButton}
          href={manageIcsUrl(token)}
          download
          iconStart="calendar"
          fullWidth
        >
          {pl.confirmation.addToCalendar}
        </LinkButton>
      )}
    </Card>
  );
}
