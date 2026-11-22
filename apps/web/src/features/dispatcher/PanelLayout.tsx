import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useAppointmentList, useMe } from '../../api/queries';
import { navItemsFor } from '../../app/navigation';
import { Icon } from '../../components/icons/Icon';
import { cx } from '../../components/ui/cx';
import { pl } from '../../i18n/pl';
import { AppointmentDrawer } from './AppointmentDrawer';
import { useOpenAppointment } from './panel-state';
import styles from './Panel.module.scss';

/**
 * Panel personelu: zakładki (kalendarz, kolejka do weryfikacji z licznikiem, tabela) i wspólna
 * szuflada szczegółów sterowana parametrem URL. Na telefonie pasek zakładek przewija się poziomo –
 * aktywna zakładka jest wtedy przewijana do widoku.
 */
export function PanelLayout() {
  const { data: user } = useMe();
  const { openId, close } = useOpenAppointment();
  const pending = useAppointmentList({ status: ['PENDING_VERIFICATION'], page: 1, pageSize: 1 });
  const tabs = navItemsFor(user).filter((item) => item.to.startsWith('/panel'));
  const nav = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    nav.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  return (
    <div className={styles.panel} data-wide="">
      <nav ref={nav} className={styles.tabs} aria-label={pl.nav.staffNav}>
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end ?? false}
            className={({ isActive }) => cx(styles.tab, isActive && styles.tabActive)}
          >
            <Icon name={tab.icon} size={20} />
            <span>{tab.label}</span>
            {tab.to === '/panel/weryfikacja' && (pending.data?.total ?? 0) > 0 && (
              <span className={styles.count}>{pending.data?.total}</span>
            )}
          </NavLink>
        ))}
      </nav>
      <Outlet />
      <AppointmentDrawer id={openId} onClose={close} />
    </div>
  );
}
