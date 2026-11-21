import { NavLink, Outlet, useSearchParams } from 'react-router';
import { useCarrierCompany } from '../../api/queries';
import { Icon } from '../../components/icons/Icon';
import type { IconName } from '../../components/icons/names';
import { cx } from '../../components/ui/cx';
import { pl } from '../../i18n/pl';
import styles from '../dispatcher/Panel.module.scss';
import { CarrierAppointmentDrawer } from './CarrierAppointmentDrawer';
import { CarrierStatusNotice } from './CarrierStatusNotice';

const t = pl.carrierPanel;
export const CARRIER_DRAWER_PARAM = 'awizacja';

const TABS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/przewoznik', label: t.tabs.appointments, icon: 'viewList', end: true },
  { to: '/przewoznik/flota', label: t.tabs.fleet, icon: 'truck' },
  { to: '/przewoznik/firma', label: t.tabs.company, icon: 'building' },
];

/** Panel przewoźnika: status umowy/OCP, zakładki i szuflada szczegółów awizacji (`?awizacja=`). */
export function CarrierLayout() {
  const company = useCarrierCompany();
  const [params, setParams] = useSearchParams();
  const openId = params.get(CARRIER_DRAWER_PARAM);

  const close = () => {
    const next = new URLSearchParams(params);
    next.delete(CARRIER_DRAWER_PARAM);
    setParams(next, { replace: true });
  };

  return (
    <div className={styles.panel} data-wide="">
      {company.data && <CarrierStatusNotice company={company.data} />}
      <nav className={styles.tabs} aria-label={t.nav}>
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
      <CarrierAppointmentDrawer id={openId} onClose={close} />
    </div>
  );
}
