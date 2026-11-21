import { useState } from 'react';
import { useCancelManagedAppointment } from '../../api/queries';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Dialog';
import { Alert, Card } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import styles from './ManagePage.module.scss';

const t = pl.manage;

/** Anulowanie przez gościa – z potwierdzeniem w oknie (operacji nie da się cofnąć). */
export function CancelSection({ token }: { token: string }) {
  const [confirming, setConfirming] = useState(false);
  const cancel = useCancelManagedAppointment(token);
  const toast = useToast();

  const submit = () =>
    cancel.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        toast.show({ title: t.cancelled });
      },
    });

  return (
    <Card title={t.cancelTitle} headingLevel={2}>
      <p className={styles.muted}>{t.cancelHint}</p>
      <Button
        className={styles.icsButton}
        variant="danger"
        iconStart="ban"
        fullWidth
        onClick={() => setConfirming(true)}
      >
        {t.cancel}
      </Button>
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        size="sm"
        title={t.cancelConfirm}
        description={t.cancelHint}
        footer={
          <>
            <Button onClick={() => setConfirming(false)}>{t.keep}</Button>
            <Button variant="danger" loading={cancel.isPending} onClick={submit}>
              {t.cancel}
            </Button>
          </>
        }
      >
        {cancel.isError && <Alert tone="danger" role="alert" title={cancel.error.message} />}
      </Modal>
    </Card>
  );
}
