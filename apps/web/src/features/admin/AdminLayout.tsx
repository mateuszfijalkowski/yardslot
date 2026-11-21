import { NavLink, Outlet } from 'react-router';
import { Icon } from '../../components/icons/Icon';
import type { IconName } from '../../components/icons/names';
import { cx } from '../../components/ui/cx';
import { pl } from '../../i18n/pl';
import styles from '../dispatcher/Panel.module.scss';

const TABS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/admin', label: pl.nav.adminUsers, icon: 'users', end: true },
  { to: '/admin/plac', label: pl.nav.adminYard, icon: 'settings' },
];

/** Panel administratora: zakładki (konta, przewoźnicy, plac, log audytu) – ten sam układ co panel personelu. */
export function AdminLayout() {
  return (
    <div className={styles.panel} data-wide="">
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
