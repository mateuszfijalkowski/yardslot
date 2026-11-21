import type { AuditLogEntry } from '@yardslot/shared';
import { useSearchParams } from 'react-router';
import { useAuditActions, useAuditLog } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { type Column, DataTable, Pagination } from '../../components/ui/DataTable';
import { Alert, EmptyState } from '../../components/ui/Feedback';
import { Field, Input, Select } from '../../components/ui/Field';
import { pl } from '../../i18n/pl';
import { formatDateTime } from '../../lib/time';
import styles from './Admin.module.scss';

const t = pl.admin;
const PAGE_SIZE = 50;

/** Szczegóły wpisu jako krótki tekst (metadane są bez danych osobowych). */
function details(entry: AuditLogEntry): string {
  const entries = Object.entries(entry.metadata);
  if (entries.length === 0) return '—';
  return entries
    .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join(' · ');
}

/** Log audytowy: najnowsze najpierw, filtr akcji (także całe grupy, np. `auth.*`) i dni. */
export function AuditPage() {
  const [params, setParams] = useSearchParams();
  const action = params.get('akcja') ?? '';
  const page = Math.max(1, Number(params.get('strona')) || 1);
  const actions = useAuditActions();
  const log = useAuditLog({
    page,
    pageSize: PAGE_SIZE,
    ...(action && { action }),
    ...(params.get('od') && { from: params.get('od')! }),
    ...(params.get('do') && { to: params.get('do')! }),
  });

  const setFilter = (patch: Record<string, string | null>, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (resetPage) next.delete('strona');
    setParams(next, { replace: true });
  };

  const groups = [...new Set((actions.data ?? []).map((a) => a.split('.')[0]))];
  const c = t.auditColumns;
  const columns: Column<AuditLogEntry>[] = [
    { id: 'time', header: c.time, render: (e) => formatDateTime(e.createdAt) },
    { id: 'action', header: c.action, primary: true, mono: true, render: (e) => e.action },
    {
      id: 'actor',
      header: c.actor,
      render: (e) =>
        e.actor ? (
          `${e.actor.firstName} ${e.actor.lastName}`
        ) : (
          <span className={styles.muted}>{t.auditSystem}</span>
        ),
    },
    {
      id: 'entity',
      header: c.entity,
      hideOnMobile: true,
      render: (e) => (e.entityId ? `${e.entityType} ${e.entityId.slice(0, 8)}…` : e.entityType),
    },
    { id: 'ip', header: c.ip, hideOnMobile: true, mono: true, render: (e) => e.ip ?? '—' },
    {
      id: 'details',
      header: c.details,
      hideOnMobile: true,
      render: (e) => <span className={styles.auditDetails}>{details(e)}</span>,
    },
  ];

  return (
    <div className={styles.page}>
      <PageHeader title={t.auditTitle} description={t.auditLead} />
      <section className={styles.filters} aria-label={pl.dispatcher.filters}>
        <Field label={t.auditAction}>
          <Select value={action} onChange={(e) => setFilter({ akcja: e.target.value })}>
            <option value="">{t.auditAllActions}</option>
            {groups.map((g) => (
              <option key={`${g}.*`} value={`${g}.*`}>
                {g}.*
              </option>
            ))}
            {(actions.data ?? []).map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t.auditFrom}>
          <Input
            type="date"
            value={params.get('od') ?? ''}
            onChange={(e) => setFilter({ od: e.target.value })}
          />
        </Field>
        <Field label={t.auditTo}>
          <Input
            type="date"
            value={params.get('do') ?? ''}
            onChange={(e) => setFilter({ do: e.target.value })}
          />
        </Field>
      </section>
      {log.isError && <Alert tone="danger" role="alert" title={log.error.message} />}
      <DataTable
        caption={t.auditTitle}
        columns={columns}
        rows={log.data?.items ?? []}
        getRowKey={(e) => e.id}
        loading={log.isPending}
        empty={<EmptyState icon="shield" title={t.auditEmpty} />}
      />
      {log.data && log.data.total > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={log.data.total}
          onPageChange={(p) => setFilter({ strona: String(p) }, false)}
        />
      )}
    </div>
  );
}
