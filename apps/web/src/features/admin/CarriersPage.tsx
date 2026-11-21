import type { CarrierCompanyResponse } from '@yardslot/shared';
import { useState } from 'react';
import { useAdminCarriers } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { type Column, DataTable } from '../../components/ui/DataTable';
import { Alert, EmptyState } from '../../components/ui/Feedback';
import { pl } from '../../i18n/pl';
import { formatDateShort } from '../../lib/time';
import styles from './Admin.module.scss';
import { CarrierFormModal } from './CarrierFormModal';
import { EligibilityBadge } from './EligibilityBadge';

const t = pl.admin;

/** Firmy przewozowe: umowy, OCP, zawieszenie – z oceną możliwości rezerwacji. */
export function CarriersPage() {
  const carriers = useAdminCarriers();
  const [editing, setEditing] = useState<CarrierCompanyResponse | 'new' | null>(null);
  const f = t.carrierFields;

  const columns: Column<CarrierCompanyResponse>[] = [
    {
      id: 'name',
      header: f.name,
      primary: true,
      render: (c) => (
        <span className={styles.person}>
          <strong>{c.name}</strong>
          <span className={styles.muted}>NIP {c.nip}</span>
        </span>
      ),
    },
    { id: 'eligibility', header: f.eligibility, render: (c) => <EligibilityBadge company={c} /> },
    { id: 'contract', header: f.contract, render: (c) => formatDateShort(c.contractValidUntil) },
    { id: 'ocp', header: f.ocpValid, render: (c) => formatDateShort(c.ocpValidUntil) },
    { id: 'insurer', header: f.ocpInsurer, hideOnMobile: true, render: (c) => c.ocpInsurer },
    { id: 'users', header: f.users, align: 'end', hideOnMobile: true, render: (c) => c.userCount },
  ];

  return (
    <div className={styles.page}>
      <PageHeader
        title={t.carriersTitle}
        description={t.carriersLead}
        actions={
          <Button variant="primary" iconStart="plus" onClick={() => setEditing('new')}>
            {t.newCarrier}
          </Button>
        }
      />
      {carriers.isError && <Alert tone="danger" role="alert" title={carriers.error.message} />}
      <DataTable
        caption={t.carriersTitle}
        columns={columns}
        rows={carriers.data ?? []}
        getRowKey={(c) => c.id}
        onRowClick={(c) => setEditing(c)}
        loading={carriers.isPending}
        empty={<EmptyState icon="building" title={pl.dispatcher.noResults} />}
      />
      {editing !== null && (
        <CarrierFormModal
          company={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
