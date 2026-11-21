import type { AdminUserResponse } from '@yardslot/shared';
import { Badge } from '../../components/ui/Badge';
import { pl } from '../../i18n/pl';
import styles from './Admin.module.scss';

const t = pl.admin;

/** Stan konta: aktywne/wyłączone, blokada po nieudanych logowaniach, hasło tymczasowe (tekst + ikona). */
export function UserStateBadges({ user }: { user: AdminUserResponse }) {
  return (
    <span className={styles.badges}>
      {user.isActive ? (
        <Badge tone="success" icon="check">
          {t.state.active}
        </Badge>
      ) : (
        <Badge tone="inactive" icon="ban">
          {t.state.inactive}
        </Badge>
      )}
      {user.lockedUntil && (
        <Badge tone="danger" icon="lock">
          {t.state.locked}
        </Badge>
      )}
      {user.mustChangePassword && (
        <Badge tone="warning" icon="key">
          {t.state.mustChange}
        </Badge>
      )}
    </span>
  );
}
