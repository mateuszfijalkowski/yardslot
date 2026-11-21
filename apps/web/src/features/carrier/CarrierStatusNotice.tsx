import type { CarrierCompanyResponse } from '@yardslot/shared';
import { Alert } from '../../components/ui/Feedback';
import { pl } from '../../i18n/pl';
import { formatDateShort } from '../../lib/time';

const t = pl.carrierPanel;

/**
 * Status umowy i OCP firmy: blokada (wygasła umowa/OCP, zawieszenie) albo ostrzeżenie,
 * gdy ważność kończy się w ciągu 14 dni. Bez problemów – nic nie pokazuje.
 */
export function CarrierStatusNotice({ company }: { company: CarrierCompanyResponse }) {
  const { eligibility } = company;
  if (eligibility.problems.length > 0) {
    return (
      <Alert tone="danger" role="alert" title={t.blockedTitle}>
        <ul>
          {eligibility.problems.map((p) => (
            <li key={p}>{t.problems[p]}</li>
          ))}
        </ul>
      </Alert>
    );
  }
  if (eligibility.warnings.length > 0) {
    return (
      <Alert tone="warning" role="status" title={t.warningTitle}>
        <ul>
          {eligibility.warnings.includes('OCP_EXPIRING') && (
            <li>
              {t.ocpExpiring(formatDateShort(company.ocpValidUntil), eligibility.ocpDaysLeft)}
            </li>
          )}
          {eligibility.warnings.includes('CONTRACT_EXPIRING') && (
            <li>
              {t.contractExpiring(
                formatDateShort(company.contractValidUntil),
                eligibility.contractDaysLeft,
              )}
            </li>
          )}
        </ul>
      </Alert>
    );
  }
  return null;
}
