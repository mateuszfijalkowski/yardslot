import { type AdminUserResponse, UserRole } from '@yardslot/shared';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useAdminUsers } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { type Column, DataTable, Pagination } from '../../components/ui/DataTable';
import { Alert, EmptyState } from '../../components/ui/Feedback';
import { Field, Input, Select } from '../../components/ui/Field';
import { pl } from '../../i18n/pl';
import { formatDateTime } from '../../lib/time';
import styles from './Admin.module.scss';
import { TemporaryPasswordModal } from './TemporaryPasswordModal';
import { UserFormModal } from './UserFormModal';
import { UserStateBadges } from './UserStateBadges';

const t = pl.admin;
const PAGE_SIZE = 20;

/** Konta personelu i przewoźników: filtry w URL, tabela (na telefonie karty), tworzenie i edycja. */
export function UsersPage() {
  const [params, setParams] = useSearchParams();
  const role = params.get('rola') as UserRole | null;
  const state = params.get('stan');
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('strona')) || 1);
  const [search, setSearch] = useState(q);
  const [editing, setEditing] = useState<AdminUserResponse | 'new' | null>(null);
  const [password, setPassword] = useState<{ email: string; password: string } | null>(null);

  const list = useAdminUsers({
    page,
    pageSize: PAGE_SIZE,
    ...(role && { role }),
    ...(q && { q }),
    ...(state === 'aktywne' && { isActive: true }),
    ...(state === 'wylaczone' && { isActive: false }),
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

  const columns: Column<AdminUserResponse>[] = [
    {
      id: 'name',
      header: t.fields.name,
      primary: true,
      render: (u) => (
        <span className={styles.person}>
          <strong>
            {u.firstName} {u.lastName}
          </strong>
          <span className={styles.muted}>{u.email}</span>
        </span>
      ),
    },
    { id: 'role', header: t.fields.role, render: (u) => pl.roles[u.role] },
    {
      id: 'company',
      header: t.fields.company,
      hideOnMobile: true,
      render: (u) => u.carrierCompany?.name ?? '—',
    },
    { id: 'state', header: t.fields.state, render: (u) => <UserStateBadges user={u} /> },
    {
      id: 'lastLogin',
      header: t.fields.lastLogin,
      hideOnMobile: true,
      render: (u) => (u.lastLoginAt ? formatDateTime(u.lastLoginAt) : t.never),
    },
  ];

  return (
    <div className={styles.page}>
      <PageHeader
        title={t.usersTitle}
        description={t.usersLead}
        actions={
          <Button variant="primary" iconStart="plus" onClick={() => setEditing('new')}>
            {t.newUser}
          </Button>
        }
      />

      <form
        className={styles.filters}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setFilter({ q: search.trim() });
        }}
      >
        <Field label={t.search}>
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onBlur={() => search.trim() !== q && setFilter({ q: search.trim() })}
          />
        </Field>
        <Field label={t.fields.role}>
          <Select value={role ?? ''} onChange={(e) => setFilter({ rola: e.target.value })}>
            <option value="">{t.allRoles}</option>
            {Object.values(UserRole).map((r) => (
              <option key={r} value={r}>
                {pl.roles[r]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t.fields.state}>
          <Select value={state ?? ''} onChange={(e) => setFilter({ stan: e.target.value })}>
            <option value="">{t.allStates}</option>
            <option value="aktywne">{t.activeOnly}</option>
            <option value="wylaczone">{t.inactiveOnly}</option>
          </Select>
        </Field>
      </form>

      {list.isError && <Alert tone="danger" role="alert" title={list.error.message} />}
      <DataTable
        caption={t.usersTitle}
        columns={columns}
        rows={list.data?.items ?? []}
        getRowKey={(u) => u.id}
        onRowClick={(u) => setEditing(u)}
        loading={list.isPending}
        empty={<EmptyState icon="search" title={pl.dispatcher.noResults} />}
      />
      {list.data && list.data.total > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={list.data.total}
          onPageChange={(p) => setFilter({ strona: String(p) }, false)}
        />
      )}

      {editing !== null && (
        <UserFormModal
          user={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onPassword={(email, temporary) => setPassword({ email, password: temporary })}
        />
      )}
      <TemporaryPasswordModal value={password} onClose={() => setPassword(null)} />
    </div>
  );
}
