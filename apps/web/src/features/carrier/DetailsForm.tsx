import {
  type AppointmentType,
  type CarrierUpdateAppointmentRequest,
  carrierUpdateAppointmentRequestSchema,
  splitVinText,
} from '@yardslot/shared';
import { useMutation } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { fieldIssues } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { Alert } from '../../components/ui/Feedback';
import { Field, Input } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import { VinListField } from '../booking/VinListField';
import styles from './SelfService.module.scss';

/** Pola awizacji edytowane w tym formularzu (szuflada awizacji w panelu przewoźnika). */
export interface EditableDetails {
  referenceNumber: string;
  type: AppointmentType;
  vehicleCount: number;
  vins: string[];
  truckPlate: string;
  trailerPlate: string | null;
  driverName: string | null;
  driverPhone: string | null;
}

interface FormValues {
  vinText: string;
  truckPlate: string;
  trailerPlate: string;
  driverName: string;
  driverPhone: string;
}

type FieldName = keyof FormValues;
const FIELD_FOR_PATH: Record<string, FieldName> = {
  vins: 'vinText',
  truckPlate: 'truckPlate',
  trailerPlate: 'trailerPlate',
  driverName: 'driverName',
  driverPhone: 'driverPhone',
};

function defaults(a: EditableDetails): FormValues {
  return {
    vinText: a.vins.join('\n'),
    truckPlate: a.truckPlate,
    trailerPlate: a.trailerPlate ?? '',
    driverName: a.driverName ?? '',
    driverPhone: a.driverPhone ?? '',
  };
}

/** Tylko zmienione pola; puste pole opcjonalne = wyczyszczenie (`null`). */
function diff(start: FormValues, v: FormValues): CarrierUpdateAppointmentRequest {
  const body: CarrierUpdateAppointmentRequest = {};
  const nullable = (s: string) => (s.trim() === '' ? null : s.trim());
  if (v.vinText !== start.vinText) body.vins = splitVinText(v.vinText);
  if (v.truckPlate !== start.truckPlate) body.truckPlate = v.truckPlate;
  if (v.trailerPlate !== start.trailerPlate) body.trailerPlate = nullable(v.trailerPlate);
  if (v.driverName !== start.driverName) body.driverName = nullable(v.driverName);
  if (v.driverPhone !== start.driverPhone) body.driverPhone = nullable(v.driverPhone);
  return body;
}

/** Uzupełnienie VIN-ów (wklejanie listy z analizą na żywo), rejestracji i danych kierowcy. */
export function DetailsForm({
  appointment,
  save,
  vinsHint = pl.selfService.vinsHint,
}: {
  appointment: EditableDetails;
  /** Zapis zmian (API przewoźnika) – zwraca awizację po zmianie. */
  save: (body: CarrierUpdateAppointmentRequest) => Promise<EditableDetails>;
  vinsHint?: string;
}) {
  const start = defaults(appointment);
  const update = useMutation({ mutationFn: save });
  const toast = useToast();
  const {
    register,
    handleSubmit,
    setError,
    control,
    reset,
    formState: { errors, isDirty },
  } = useForm<FormValues>({ defaultValues: start });
  const vinText = useWatch({ control, name: 'vinText' });

  // Zapis przez `mutateAsync` + await, nie callbacki `mutate()`: po zapisie szuflada odświeża
  // awizację i montuje formularz od nowa (`key` = updatedAt) – callbacki `mutate()` odmontowanego
  // komponentu TanStack Query już nie wywołuje (komunikat o zapisie by przepadł).
  const onSubmit = handleSubmit(async (values) => {
    const body = diff(start, values);
    if (Object.keys(body).length === 0) return;
    const parsed = carrierUpdateAppointmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const name = FIELD_FOR_PATH[String(issue.path[0])];
        if (name) setError(name, { message: issue.message });
      }
      return;
    }
    try {
      const data = await update.mutateAsync(parsed.data);
      reset(defaults(data));
      toast.show({ title: pl.selfService.detailsSaved, description: data.referenceNumber });
    } catch (error) {
      for (const issue of fieldIssues(error)) {
        const name = FIELD_FOR_PATH[issue.path];
        if (name) setError(name, { message: issue.message });
      }
    }
  });

  const serverError = update.isError && fieldIssues(update.error).length === 0;

  return (
    <form className={styles.form} onSubmit={(e) => void onSubmit(e)} noValidate>
      <p className={styles.muted}>{pl.selfService.detailsHint}</p>
      {serverError && <Alert tone="danger" role="alert" title={update.error.message} />}
      <VinListField
        value={vinText}
        registration={register('vinText')}
        expected={appointment.vehicleCount}
        required={appointment.type === 'PICKUP'}
        error={errors.vinText?.message}
        deliveryHint={vinsHint}
      />
      <div className={styles.grid2}>
        <Field label={pl.appointment.fields.truck} error={errors.truckPlate?.message} required>
          <Input mono autoCapitalize="characters" {...register('truckPlate')} />
        </Field>
        <Field label={pl.appointment.fields.trailer} error={errors.trailerPlate?.message} optional>
          <Input mono autoCapitalize="characters" {...register('trailerPlate')} />
        </Field>
        <Field label={pl.booking.driverName} error={errors.driverName?.message} optional>
          <Input autoComplete="off" {...register('driverName')} />
        </Field>
        <Field label={pl.booking.driverPhone} error={errors.driverPhone?.message} optional>
          <Input type="tel" inputMode="tel" autoComplete="off" {...register('driverPhone')} />
        </Field>
      </div>
      <div className={styles.sectionActions}>
        <Button type="submit" variant="primary" loading={update.isPending} disabled={!isDirty}>
          {pl.selfService.saveDetails}
        </Button>
      </div>
    </form>
  );
}
