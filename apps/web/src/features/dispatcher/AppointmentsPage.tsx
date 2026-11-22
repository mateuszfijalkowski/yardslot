import {
  type AppointmentListQuery,
  type AppointmentResponse,
  AppointmentStatus,
  type AppointmentType,
} from '@yardslot/shared';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { API_BASE } from '../../api/client';
import { useAppointmentList, useCarriers, useMe, useYardInfo } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { Button, LinkButton } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Choice';
import { type Column, DataTable, Pagination, type SortState } from '../../components/ui/DataTable';
import { Alert, EmptyState } from '../../components/ui/Feedback';
import { Field, Input, Select } from '../../components/ui/Field';
import { pl } from '../../i18n/pl';
import { formatDateShort, formatTime, todayLocal } from '../../lib/time';
import { DRAWER_PARAM, useOpenAppointment } from './panel-state';
import styles from './Panel.module.scss';

const t = pl.dispatcher;
type SortKey = AppointmentListQuery['sort'];
const PAGE_SIZE = 20;
const SORT_KEYS: readonly SortKey[] = [
  'startAt',
  'createdAt',
  'referenceNumber',
  'status',
  'vehicleCount',
];

/**
 * Tabela awizacji: filtry (status, typ, przewoźnik, zakres dni), wyszukiwarka, sortowanie
 * i paginacja – cały stan w URL (odświeżenie i link zachowują widok). Na telefonie wiersze jako karty.
 */
export function AppointmentsPage() {
  const [params, setParams] = useSearchParams();
  const yard = useYardInfo();
  const carriers = useCarriers();
  const { open } = useOpenAppointment();
  const tz = yard.data?.timezone;

  const statuses = (params.get('status') ?? '').split(',').filter(Boolean) as AppointmentStatus[];
  const sortParam = params.get('sort') as SortKey | null;
  const sort: SortState<SortKey> = {
    key: sortParam && SORT_KEYS.includes(sortParam) ? sortParam : 'startAt',
    order: params.get('order') === 'desc' ? 'desc' : 'asc',
  };
  const page = Math.max(1, Number(params.get('strona')) || 1);
  const q = params.get('q') ?? '';
  const [search, setSearch] = useState(q);

  const setFilter = (patch: Record<string, string | null>, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    if (resetPage) next.delete('strona');
    next.delete(DRAWER_PARAM);
    setParams(next, { replace: true });
  };

  // Domyślnie awizacje od dziś (praca bieżąca) – bez tego pierwsza strona to najstarsza historia,
  // a baza liczy i sortuje całą tabelę. Wyczyszczenie daty pokazuje wszystkie (tylko po wejściu).
  useEffect(() => {
    if (!params.has('od') && !params.has('q')) setFilter({ od: todayLocal(tz) }, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tylko przy wejściu na stronę
  }, []);

  // Wyszukiwanie z opóźnieniem 300 ms – bez zapytania przy każdym znaku.
  useEffect(() => {
    if (search === q) return;
    const timer = window.setTimeout(() => setFilter({ q: search.trim() || null }), 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reagujemy tylko na wpisywany tekst
  }, [search]);

  const query: Partial<AppointmentListQuery> = {
    page,
    pageSize: PAGE_SIZE,
    sort: sort.key,
    order: sort.order,
    ...(statuses.length > 0 && { status: statuses }),
    ...(params.get('typ') && { type: params.get('typ') as AppointmentType }),
    ...(params.get('przewoznik') && { carrierCompanyId: params.get('przewoznik')! }),
    ...(params.get('od') && { from: params.get('od')! }),
    ...(params.get('do') && { to: params.get('do')! }),
    ...(q && { q }),
  };
  const list = useAppointmentList(query);
  const { data: me } = useMe();
  const canExport = me?.role === 'DISPATCHER' || me?.role === 'ADMIN';
  // Eksport z bieżącymi filtrami i sortowaniem (bez paginacji – serwer zwraca do 10 000 wierszy).
  const exportUrl = `${API_BASE}/appointments/export.csv?${new URLSearchParams(
    Object.entries(query)
      .filter(([key]) => key !== 'page' && key !== 'pageSize')
      .map(([key, value]) => [key, Array.isArray(value) ? value.join(',') : String(value)]),
  ).toString()}`;

  const toggleStatus = (status: AppointmentStatus, checked: boolean) => {
    const next = checked ? [...statuses, status] : statuses.filter((s) => s !== status);
    setFilter({ status: next.join(',') || null });
  };

  const c = t.columns;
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
    {
      id: 'vehicles',
      header: c.vehicles,
      render: (r) => r.vehicleCount,
      sortKey: 'vehicleCount',
      align: 'end',
    },
    { id: 'truck', header: c.truck, render: (r) => r.truckPlate, mono: true },
    {
      id: 'company',
      header: c.company,
      render: (r) => r.carrierCompany.name,
      hideOnMobile: true,
    },
  ];

  const hasFilters = [...params.keys()].some(
    (k) => k !== DRAWER_PARAM && k !== 'sort' && k !== 'order',
  );

  return (
    <>
      <PageHeader
        title={t.listTitle}
        actions={
          canExport && (
            <LinkButton href={exportUrl} download iconStart="download">
              {t.exportCsv}
            </LinkButton>
          )
        }
      />

      <section className={styles.filters} aria-label={t.filters}>
        <Field label={t.search}>
          <Input
            type="search"
            value={search}
            placeholder={t.searchPlaceholder}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Field>
        <Field label={t.type}>
          <Select
            value={params.get('typ') ?? ''}
            onChange={(e) => setFilter({ typ: e.target.value })}
          >
            <option value="">{t.anyType}</option>
            <option value="DELIVERY">{pl.appointmentType.DELIVERY}</option>
            <option value="PICKUP">{pl.appointmentType.PICKUP}</option>
          </Select>
        </Field>
        <Field label={t.carrier}>
          <Select
            value={params.get('przewoznik') ?? ''}
            onChange={(e) => setFilter({ przewoznik: e.target.value })}
          >
            <option value="">{t.anyCarrier}</option>
            {carriers.data?.map((carrier) => (
              <option key={carrier.id} value={carrier.id}>
                {carrier.name}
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
        <fieldset className={`${styles.statusFilters} ${styles.statusOptions}`}>
          <legend className="visually-hidden">{t.status}</legend>
          {Object.values(AppointmentStatus).map((status) => (
            <Checkbox
              key={status}
              label={pl.appointmentStatus[status]}
              checked={statuses.includes(status)}
              onChange={(e) => toggleStatus(status, e.target.checked)}
            />
          ))}
        </fieldset>
        {hasFilters && (
          <div className={styles.filterActions}>
            <Button
              variant="ghost"
              iconStart="close"
              onClick={() => {
                setSearch('');
                setParams(new URLSearchParams(), { replace: true });
              }}
            >
              {t.clearFilters}
            </Button>
          </div>
        )}
      </section>

      {list.isError && <Alert tone="danger" role="alert" title={list.error.message} />}

      <DataTable
        caption={t.listTitle}
        columns={columns}
        rows={list.data?.items ?? []}
        getRowKey={(r) => r.id}
        sort={sort}
        onSortChange={(next) => setFilter({ sort: next.key, order: next.order })}
        onRowClick={(row) => open(row.id)}
        loading={list.isPending}
        empty={<EmptyState icon="search" title={t.noResults} />}
      />
      {list.data && list.data.total > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={list.data.total}
          onPageChange={(p) => setFilter({ strona: String(p) }, false)}
        />
      )}
    </>
  );
}
