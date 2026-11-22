import {
  type AppointmentListQuery,
  type AppointmentResponse,
  AppointmentStatus,
} from '@yardslot/shared';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useCarrierAppointments, useYardInfo } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { LinkButton } from '../../components/ui/Button';
import { type Column, DataTable, Pagination, type SortState } from '../../components/ui/DataTable';
import { Alert, EmptyState } from '../../components/ui/Feedback';
import { Field, Input, Select } from '../../components/ui/Field';
import { pl } from '../../i18n/pl';
import { formatDateShort, formatTime } from '../../lib/time';
import styles from '../admin/Admin.module.scss';
import { CARRIER_DRAWER_PARAM } from './CarrierLayout';

const t = pl.carrierPanel;
const c = pl.dispatcher.columns;
type SortKey = AppointmentListQuery['sort'];
const PAGE_SIZE = 20;

/** Moje awizacje: filtry w URL (status, zakres dni, wyszukiwarka), sortowanie, paginacja. */
export function CarrierAppointmentsPage() {
  const [params, setParams] = useSearchParams();
  const yard = useYardInfo();
  const tz = yard.data?.timezone;
  const status = params.get('status') as AppointmentStatus | null;
  const q = params.get('q') ?? '';
  const [search, setSearch] = useState(q);
  const page = Math.max(1, Number(params.get('strona')) || 1);
  const sort: SortState<SortKey> = {
    key: (params.get('sort') as SortKey | null) ?? 'startAt',
    order: params.get('order') === 'asc' ? 'asc' : 'desc',
  };

  const setFilter = (patch: Record<string, string | null>, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (resetPage) next.delete('strona');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (search === q) return;
    const timer = window.setTimeout(() => setFilter({ q: search.trim() || null }), 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reagujemy tylko na wpisywany tekst
  }, [search]);

  const list = useCarrierAppointments({
    page,
    pageSize: PAGE_SIZE,
    sort: sort.key,
    order: sort.order,
    ...(status && { status: [status] }),
    ...(params.get('od') && { from: params.get('od')! }),
    ...(params.get('do') && { to: params.get('do')! }),
    ...(q && { q }),
  });

  const columns: Column<AppointmentResponse, SortKey>[] = [
    {
      id: 'ref',
      header: c.reference,
      render: (r) => r.referenceNumber,
      sortKey: 'referenceNumber',
      mono: true,
      primary: true,
    },
    {
      id: 'term',
      header: c.term,
      render: (r) => `${formatDateShort(r.startAt, tz)}, ${formatTime(r.startAt, tz)}`,
      sortKey: 'startAt',
    },
    {
      id: 'status',
      header: c.status,
      render: (r) => <StatusBadge status={r.status} />,
      sortKey: 'status',
    },
    {
      id: 'type',
      header: c.type,
      render: (r) => (
        <Badge tone="neutral" icon={r.type === 'DELIVERY' ? 'delivery' : 'pickup'}>
          {pl.appointmentType[r.type]}
        </Badge>
      ),
    },
    { id: 'vehicles', header: c.vehicles, render: (r) => r.vehicleCount, align: 'end' },
    { id: 'truck', header: c.truck, render: (r) => r.truckPlate, mono: true },
  ];

  return (
    <div className={styles.page}>
      <PageHeader
        title={t.tabs.appointments}
        description={t.appointmentsLead}
        actions={
          <LinkButton to="/rezerwacja" variant="primary" iconStart="plus">
            {t.newAppointment}
          </LinkButton>
        }
      />
      <section className={styles.carrierFilters} aria-label={pl.dispatcher.filters}>
        <Field label={t.search}>
          <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
        <Field label={t.status}>
          <Select value={status ?? ''} onChange={(e) => setFilter({ status: e.target.value })}>
            <option value="">{t.allStatuses}</option>
            {Object.values(AppointmentStatus).map((s) => (
              <option key={s} value={s}>
                {pl.appointmentStatus[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t.from}>
          <Input
            type="date"
            value={params.get('od') ?? ''}
            onChange={(e) => setFilter({ od: e.target.value })}
          />
        </Field>
        <Field label={t.to}>
          <Input
            type="date"
            value={params.get('do') ?? ''}
            onChange={(e) => setFilter({ do: e.target.value })}
          />
        </Field>
      </section>
      {list.isError && <Alert tone="danger" role="alert" title={list.error.message} />}
      <DataTable
        caption={t.tabs.appointments}
        columns={columns}
        rows={list.data?.items ?? []}
        getRowKey={(r) => r.id}
        sort={sort}
        onSortChange={(next) => setFilter({ sort: next.key, order: next.order })}
        onRowClick={(row) => setFilter({ [CARRIER_DRAWER_PARAM]: row.id }, false)}
        loading={list.isPending}
        empty={<EmptyState icon="truck" title={t.empty} />}
      />
      {list.data && list.data.total > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={list.data.total}
          onPageChange={(p) => setFilter({ strona: String(p) }, false)}
        />
      )}
    </div>
  );
}
