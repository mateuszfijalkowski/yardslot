import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/Feedback';
import { pl } from '../i18n/pl';

const homeLink = <Link to="/">{pl.errors.backHome}</Link>;

export function NotFoundPage() {
  return (
    <EmptyState
      icon="search"
      title={pl.errors.notFoundTitle}
      description={pl.errors.notFound}
      action={homeLink}
    />
  );
}

export function ForbiddenPage() {
  return (
    <EmptyState
      icon="ban"
      title={pl.errors.forbiddenTitle}
      description={pl.errors.forbidden}
      action={homeLink}
    />
  );
}

/** Błąd renderowania / ładowania trasy – zamiast białego ekranu. */
export function RouteErrorPage() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  console.error(error);
  return (
    <EmptyState
      icon="error"
      title={pl.errors.title}
      description={pl.errors.generic}
      action={
        <Button iconStart="refresh" onClick={() => window.location.reload()}>
          {pl.errors.retry}
        </Button>
      }
    />
  );
}
