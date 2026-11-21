import { Link } from 'react-router';
import { PageHeader } from '../../components/layout/PageHeader';
import { Alert } from '../../components/ui/Feedback';
import { pl } from '../../i18n/pl';

/** Miejsce na panel przewoźnika (etap E4) – konto CARRIER loguje się już teraz. */
export function CarrierPanelPage() {
  return (
    <>
      <PageHeader title={pl.carrierPanel.title} />
      <Alert tone="info">
        <p>{pl.carrierPanel.soon}</p>
        <p>
          <Link to="/">{pl.nav.home}</Link>
        </p>
      </Alert>
    </>
  );
}
