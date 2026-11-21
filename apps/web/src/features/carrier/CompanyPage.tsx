import { useCarrierCompany } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Alert, Card, Skeleton } from '../../components/ui/Feedback';
import { pl } from '../../i18n/pl';
import { formatDateShort } from '../../lib/time';
import styles from '../manage/ManagePage.module.scss';

const t = pl.carrierPanel;
const money = new Intl.NumberFormat('pl-PL', {
  style: 'currency',
  currency: 'PLN',
  maximumFractionDigits: 0,
});

/** Dane firmy, umowy i polisy OCP (tylko do odczytu – aktualizuje administrator placu). */
export function CompanyPage() {
  const company = useCarrierCompany();
  return (
    <div className={styles.page}>
      <PageHeader title={t.companyTitle} description={t.companyLead} />
      {company.isError && <Alert tone="danger" role="alert" title={company.error.message} />}
      {company.isPending ? (
        <Skeleton height="280px" />
      ) : company.data ? (
        <Card title={company.data.name} headingLevel={2}>
          <dl className={styles.dl}>
            <div>
              <dt>{t.fields.nip}</dt>
              <dd className={styles.mono}>{company.data.nip}</dd>
            </div>
            <div>
              <dt>{t.fields.status}</dt>
              <dd>
                {company.data.status === 'ACTIVE' ? (
                  <Badge tone="success" icon="check">
                    {t.companyStatus.ACTIVE}
                  </Badge>
                ) : (
                  <Badge tone="danger" icon="ban">
                    {t.companyStatus.SUSPENDED}
                  </Badge>
                )}
              </dd>
            </div>
            <div>
              <dt>{t.fields.contract}</dt>
              <dd>{formatDateShort(company.data.contractValidUntil)}</dd>
            </div>
            <div>
              <dt>{t.fields.ocpValid}</dt>
              <dd>{formatDateShort(company.data.ocpValidUntil)}</dd>
            </div>
            <div>
              <dt>{t.fields.ocpInsurer}</dt>
              <dd>{company.data.ocpInsurer}</dd>
            </div>
            <div>
              <dt>{t.fields.ocpPolicy}</dt>
              <dd className={styles.mono}>{company.data.ocpPolicyNumber}</dd>
            </div>
            <div>
              <dt>{t.fields.ocpSum}</dt>
              <dd>{money.format(company.data.ocpSumInsured)}</dd>
            </div>
            <div>
              <dt>{t.fields.email}</dt>
              <dd>{company.data.contactEmail}</dd>
            </div>
            <div>
              <dt>{t.fields.phone}</dt>
              <dd>{company.data.phone}</dd>
            </div>
          </dl>
          {company.data.eligibility.canBook && <p className={styles.muted}>{t.canBook}</p>}
        </Card>
      ) : null}
    </div>
  );
}
