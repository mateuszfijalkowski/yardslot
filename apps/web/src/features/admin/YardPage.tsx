import { useAdminYard } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Alert, Skeleton } from '../../components/ui/Feedback';
import { pl } from '../../i18n/pl';
import styles from './Admin.module.scss';
import { ClosuresCard } from './yard/ClosuresCard';
import { HoursCard } from './yard/HoursCard';
import { RulesCard } from './yard/RulesCard';

/**
 * Konfiguracja placu: reguły rezerwacji, godziny pracy i blokady – dane w bazie
 * edytowane przez admina, działają od razu dla nowych rezerwacji.
 */
export function YardPage() {
  const yard = useAdminYard();
  return (
    <div className={styles.page}>
      <PageHeader title={pl.admin.yardTitle} description={pl.admin.yardLead} />
      {yard.isError && <Alert tone="danger" role="alert" title={yard.error.message} />}
      {yard.isPending ? (
        <Skeleton height="420px" />
      ) : yard.data ? (
        <div className={styles.yardLayout}>
          <RulesCard yard={yard.data} />
          <div className={styles.column}>
            <HoursCard yard={yard.data} />
            <ClosuresCard yard={yard.data} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
