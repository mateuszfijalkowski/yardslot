import type { UserRole } from '@yardslot/shared';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useMe } from '../api/queries';
import { Spinner } from '../components/ui/Spinner';
import { ForbiddenPage } from './StatusPages';

/**
 * Ochrona trasy po stronie UI (wygoda) – prawdziwą kontrolę robi API (RBAC, ADR 0009).
 * Gość → logowanie z powrotem na żądany adres; zła rola → „Brak dostępu”. ADMIN ma dostęp wszędzie.
 */
export function RequireRole({
  roles,
  children,
}: {
  roles?: readonly UserRole[];
  children: ReactNode;
}) {
  const { data: user, isPending } = useMe();
  const location = useLocation();
  if (isPending) return <Spinner label />;
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/logowanie?next=${next}`} replace />;
  }
  if (roles && user.role !== 'ADMIN' && !roles.includes(user.role)) return <ForbiddenPage />;
  return <>{children}</>;
}
