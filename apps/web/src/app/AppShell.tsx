import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useLogout, useMe } from '../api/queries';
import { Icon } from '../components/icons/Icon';
import type { IconName } from '../components/icons/names';
import { Button, IconButton } from '../components/ui/Button';
import { cx } from '../components/ui/cx';
import { Drawer } from '../components/ui/Dialog';
import { useToast } from '../components/ui/toast-context';
import { pl } from '../i18n/pl';
import { useLiveUpdates } from '../features/live/useLiveUpdates';
import { type ThemeMode, useTheme } from '../theme/theme';
import styles from './AppShell.module.scss';
import { navItemsFor } from './navigation';

const THEME_ORDER: ThemeMode[] = ['system', 'light', 'dark'];
const THEME_ICON: Record<ThemeMode, IconName> = { system: 'monitor', light: 'sun', dark: 'moon' };

function ThemeToggle() {
  const { mode, setMode } = useTheme();
  const next = THEME_ORDER[(THEME_ORDER.indexOf(mode) + 1) % THEME_ORDER.length]!;
  return (
    <IconButton
      icon={THEME_ICON[mode]}
      label={`${pl.theme.label}: ${pl.theme[mode]} – ${pl.nav.themeToggle}`}
      onClick={() => setMode(next)}
    />
  );
}

/** Układ aplikacji: nagłówek z nawigacją (na telefonie w szufladzie), treść, link „przejdź do treści”. */
export function AppShell() {
  const { data: user } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const items = navItemsFor(user);
  const live = useLiveUpdates(user);

  const doLogout = () => {
    setMenuOpen(false);
    logout.mutate(undefined, {
      onSettled: () => {
        toast.show({ tone: 'info', title: pl.login.loggedOut });
        void navigate('/');
      },
    });
  };

  // Na desktopie sekcje panelu są zakładkami w samym panelu – w nagłówku jedna pozycja „Panel”.
  const desktopItems = items.filter((item) => !item.to.startsWith('/panel'));
  if (items.some((item) => item.to.startsWith('/panel'))) {
    desktopItems.push({ to: '/panel', label: pl.nav.panel, icon: 'viewWeek' });
  }

  const links = (onNavigate?: () => void, list = items) =>
    list.map((item) => (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end ?? false}
        className={({ isActive }) => cx(styles.navLink, isActive && styles.active)}
        onClick={onNavigate}
      >
        <Icon name={item.icon} size={20} />
        <span>{item.label}</span>
      </NavLink>
    ));

  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#main">
        {pl.nav.skipToContent}
      </a>
      <header className={styles.header}>
        <Link to="/" className={styles.brand} aria-label={`${pl.app.name} – ${pl.nav.home}`}>
          <span className={styles.logo} aria-hidden="true">
            <Icon name="barrier" size={24} />
          </span>
          <span className={styles.brandName}>{pl.app.name}</span>
        </Link>

        <nav className={styles.desktopNav} aria-label={pl.nav.mainNav}>
          {links(undefined, desktopItems)}
        </nav>

        <div className={styles.actions}>
          {live && (
            <span
              className={cx(styles.live, styles[`live-${live}`])}
              role="status"
              title={pl.live[live]}
            >
              <span className={styles.liveDot} aria-hidden="true" />
              <span className={styles.liveLabel}>{pl.live[live]}</span>
            </span>
          )}
          <ThemeToggle />
          {user ? (
            <div className={styles.account}>
              <Link to="/konto/haslo" className={styles.user} title={pl.nav.changePassword}>
                <Icon name="user" size={20} />
                <span>
                  <span className={styles.userName}>
                    {user.firstName} {user.lastName}
                  </span>
                  <span className={styles.userRole}>{pl.roles[user.role]}</span>
                </span>
              </Link>
              <IconButton icon="logout" label={pl.nav.logout} onClick={doLogout} />
            </div>
          ) : (
            location.pathname !== '/logowanie' && (
              <Link to="/logowanie" className={styles.loginLink}>
                <Icon name="user" size={20} />
                <span>{pl.nav.login}</span>
              </Link>
            )
          )}
          <IconButton
            icon="menu"
            label={pl.nav.menu}
            className={styles.menuButton}
            onClick={() => setMenuOpen(true)}
          />
        </div>
      </header>

      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title={pl.nav.menu}>
        <nav className={styles.mobileNav} aria-label={pl.nav.mainNav}>
          {links(() => setMenuOpen(false))}
          {user ? (
            <>
              <NavLink
                to="/konto/haslo"
                className={styles.navLink}
                onClick={() => setMenuOpen(false)}
              >
                <Icon name="user" size={20} />
                <span>{pl.nav.changePassword}</span>
              </NavLink>
              <Button variant="secondary" iconStart="logout" onClick={doLogout} fullWidth>
                {pl.nav.logout}
              </Button>
            </>
          ) : (
            <NavLink to="/logowanie" className={styles.navLink} onClick={() => setMenuOpen(false)}>
              <Icon name="user" size={20} />
              <span>{pl.nav.login}</span>
            </NavLink>
          )}
        </nav>
      </Drawer>

      {live === 'offline' && (
        <div className={styles.offlineBar} role="alert">
          <Icon name="warning" size={20} />
          <span>{pl.live.offlineBar}</span>
        </div>
      )}

      <main id="main" className={styles.main} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
