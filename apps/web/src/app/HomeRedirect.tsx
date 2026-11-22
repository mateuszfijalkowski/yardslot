import { Navigate } from 'react-router';
import { useMe } from '../api/queries';
import { Spinner } from '../components/ui/Spinner';
import { homeFor } from './navigation';

/**
 * Strona główna: aplikacja działa tylko po zalogowaniu (ADR 0015) – niezalogowany trafia na
 * logowanie, zalogowany na widok startowy swojej roli.
 */
export function HomeRedirect() {
  const { data: user, isPending } = useMe();
  if (isPending) return <Spinner label />;
  return <Navigate to={user ? homeFor(user) : '/logowanie'} replace />;
}
