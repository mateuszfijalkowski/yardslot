import type { CarrierCompanyResponse } from '@yardslot/shared';
import { Badge } from '../../components/ui/Badge';
import { pl } from '../../i18n/pl';

const t = pl.admin;

/** Stan rezerwacji firmy: zablokowane / wygasa za N dni / możliwe (kolor + ikona + tekst). */
export function EligibilityBadge({ company }: { company: CarrierCompanyResponse }) {
  const e = company.eligibility;
  if (!e.canBook) {
    return (
      <Badge tone="danger" icon="ban">
        {t.eligibility.blocked}
      </Badge>
    );
  }
  if (e.warnings.length > 0) {
    return (
      <Badge tone="warning" icon="warning">
        {t.eligibility.expiring(Math.min(e.ocpDaysLeft, e.contractDaysLeft))}
      </Badge>
    );
  }
  return (
    <Badge tone="success" icon="check">
      {t.eligibility.ok}
    </Badge>
  );
}
