import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAdminCarriers } from '../../api/queries';
import { Alert } from '../../components/ui/Feedback';
import { Icon } from '../../components/icons/Icon';
import type { IconName } from '../../components/icons/names';
import { cx } from '../../components/ui/cx';
import { pl } from '../../i18n/pl';
import styles from '../dispatcher/Panel.module.scss';

const TABS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/admin', label: pl.nav.adminUsers, icon: 'users', end: true },
  { to: '/admin/przewoznicy', label: pl.nav.adminCarriers, icon: 'building' },
  { to: '/admin/plac', label: pl.nav.adminYard, icon: 'settings' },
  { to: '/admin/audyt', label: pl.nav.adminAudit, icon: 'shield' },
];

/** Panel administratora: zakładki (konta, przewoźnicy, plac, log audytu) – ten sam układ co panel personelu. */
export function AdminLayout() {
  const carriers = useAdminCarriers();
  const { pathname } = useLocation();
  // „Dashboard” admina: firmy z OCP/umową wygasającą w ciągu 14 dni lub już nieważną.
  const attention = (carriers.data ?? []).filter(
    (c) => c.status === 'ACTIVE' && (!c.eligibility.canBook || c.eligibility.warnings.length > 0),
  );
  return (
    <div className={styles.panel} data-wide="">
      {attention.length > 0 && (
        <Alert tone="warning" role="status" title={pl.admin.ocpBannerTitle}>
          <p>{pl.admin.ocpBanner(attention.length)}</p>
          {pathname !== '/admin/przewoznicy' && (
            <p>
              <Link to="/admin/przewoznicy">{pl.admin.showCarriers}</Link>
            </p>
          )}
        </Alert>
      )}
      <nav className={styles.tabs} aria-label={pl.nav.adminNav}>
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end ?? false}
            className={({ isActive }) => cx(styles.tab, isActive && styles.tabActive)}
          >
            <Icon name={tab.icon} size={20} />
            <span>{tab.label}</span>
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
