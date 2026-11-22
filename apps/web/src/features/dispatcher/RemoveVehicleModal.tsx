import type { AppointmentResponse } from '@yardslot/shared';
import { useState } from 'react';
import { fieldIssues } from '../../api/client';
import { useRemoveVehicle } from '../../api/queries';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Dialog';
import { Alert } from '../../components/ui/Feedback';
import { Field, Select, Textarea } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import styles from './AppointmentDrawer.module.scss';

const t = pl.removeVehicle;

/**
 * „Nie zabrano auta” (brama przy wyjeździe, dyspozytor w szczegółach): wybór VIN-u (gdy każde
 * auto ma VIN – wymagany) i powód. Awizacja zapisuje faktyczną liczbę aut.
 */
export function RemoveVehicleModal({
  appointment,
  open,
  onClose,
}: {
  appointment: AppointmentResponse;
  open: boolean;
  onClose: () => void;
}) {
  const allHaveVin = appointment.vins.length >= appointment.vehicleCount;
  const [vin, setVin] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const remove = useRemoveVehicle();
  const toast = useToast();

  const submit = () => {
    const next: Record<string, string> = {};
    if (allHaveVin && !vin) next['vin'] = t.vinRequired;
    if (!reason.trim()) next['reason'] = t.reasonRequired;
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    remove.mutate(
      { id: appointment.id, body: { ...(vin && { vin }), reason: reason.trim() } },
      {
        onSuccess: (updated) => {
          toast.show({
            title: t.done,
            description: `${updated.referenceNumber} · ${pl.format.vehicles(updated.vehicleCount)}`,
          });
          setVin('');
          setReason('');
          onClose();
        },
        onError: (error) =>
          setErrors(Object.fromEntries(fieldIssues(error).map((i) => [i.path, i.message]))),
      },
    );
  };

  const serverError =
    remove.isError && fieldIssues(remove.error).length === 0 ? remove.error.message : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={t.title}
      description={t.hint(appointment.vehicleCount)}
      footer={
        <>
          <Button onClick={onClose}>{pl.selfService.keep}</Button>
          <Button variant="primary" loading={remove.isPending} onClick={submit}>
            {t.submit}
          </Button>
        </>
      }
    >
      <div className={styles.stack}>
        {serverError && <Alert tone="danger" role="alert" title={serverError} />}
        {appointment.vins.length > 0 && (
          <Field label={t.vin} error={errors['vin']} required={allHaveVin} optional={!allHaveVin}>
            <Select value={vin} onChange={(e) => setVin(e.target.value)}>
              <option value="">{allHaveVin ? t.pickVin : t.noVin}</option>
              {appointment.vins.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t.reason} error={errors['reason']} required>
          <Textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
