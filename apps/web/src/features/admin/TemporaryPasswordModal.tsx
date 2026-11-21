import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Dialog';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import styles from './Admin.module.scss';

const t = pl.admin;

/** Hasło tymczasowe pokazywane raz – po zamknięciu okna nie da się go odczytać (w bazie jest hash). */
export function TemporaryPasswordModal({
  value,
  onClose,
}: {
  value: { email: string; password: string } | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const copy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value.password);
      toast.show({ title: t.copied, tone: 'info' });
    } catch {
      // brak dostępu do schowka – hasło jest widoczne w oknie
    }
  };

  return (
    <Modal
      open={value !== null}
      onClose={onClose}
      size="sm"
      title={t.passwordTitle}
      description={value ? t.passwordLead(value.email) : undefined}
      footer={
        <>
          <Button iconStart="copy" onClick={() => void copy()}>
            {t.copyPassword}
          </Button>
          <Button variant="primary" onClick={onClose}>
            {t.close}
          </Button>
        </>
      }
    >
      {value && (
        <p className={styles.password} data-testid="temporary-password">
          {value.password}
        </p>
      )}
    </Modal>
  );
}
