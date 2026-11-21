import {
  type DriverResponse,
  driverRequestSchema,
  type TruckResponse,
  truckRequestSchema,
} from '@yardslot/shared';
import { useState } from 'react';
import { fieldIssues } from '../../api/client';
import {
  useCarrierDrivers,
  useCarrierTrucks,
  useDeleteFleetItem,
  useSaveFleetItem,
} from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Card, Skeleton } from '../../components/ui/Feedback';
import { Field, Input } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import styles from '../admin/Admin.module.scss';

const t = pl.carrierPanel;

type Kind = 'drivers' | 'trucks';
interface Row {
  id: string;
  primary: string;
  secondary: string;
}

/** Znacznik „nowa pozycja” w stanie edycji (zamiast identyfikatora). */
const NEW = '__new__';

const FIELDS: Record<Kind, [string, string]> = {
  drivers: ['name', 'phone'],
  trucks: ['truckPlate', 'trailerPlate'],
};

/** Lista z formularzem dodawania/edycji (kierowcy albo lawety). */
function FleetList({ kind, rows, loading }: { kind: Kind; rows: Row[]; loading: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [values, setValues] = useState<[string, string]>(['', '']);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useSaveFleetItem<Record<string, string | null>>(kind);
  const remove = useDeleteFleetItem(kind);
  const toast = useToast();
  const [first, second] = FIELDS[kind];
  const labels =
    kind === 'drivers' ? [t.driverName, t.driverPhone] : [t.truckPlate, t.trailerPlate];

  const start = (row: Row | null) => {
    setEditing(row ? row.id : NEW);
    setValues(row ? [row.primary, row.secondary] : ['', '']);
    setErrors({});
  };

  const submit = () => {
    const raw = { [first]: values[0], [second]: values[1] };
    const parsed = (kind === 'drivers' ? driverRequestSchema : truckRequestSchema).safeParse(raw);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    save.mutate(
      { ...(editing !== NEW && editing && { id: editing }), body: parsed.data },
      {
        onSuccess: () => {
          setEditing(null);
          toast.show({ title: t.saved });
        },
        onError: (error) =>
          setErrors(Object.fromEntries(fieldIssues(error).map((i) => [i.path, i.message]))),
      },
    );
  };

  const form = (
    <form
      className={styles.fleetForm}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
    >
      <Field label={labels[0]} error={errors[first]} required>
        <Input
          mono={kind === 'trucks'}
          value={values[0]}
          onChange={(e) => setValues([e.target.value, values[1]])}
        />
      </Field>
      <Field
        label={labels[1]}
        error={errors[second]}
        required={kind === 'drivers'}
        optional={kind === 'trucks'}
      >
        <Input
          mono={kind === 'trucks'}
          type={kind === 'drivers' ? 'tel' : 'text'}
          value={values[1]}
          onChange={(e) => setValues([values[0], e.target.value])}
        />
      </Field>
      <div className={styles.inlineActions}>
        <Button type="submit" variant="primary" loading={save.isPending}>
          {t.save}
        </Button>
        <Button variant="ghost" onClick={() => setEditing(null)}>
          {pl.appointment.actions.back}
        </Button>
      </div>
    </form>
  );

  return (
    <Card
      title={kind === 'drivers' ? t.driversTitle : t.trucksTitle}
      headingLevel={2}
      actions={
        editing === null && (
          <Button size="sm" iconStart="plus" onClick={() => start(null)}>
            {kind === 'drivers' ? t.addDriver : t.addTruck}
          </Button>
        )
      }
    >
      {editing === NEW && form}
      {loading ? (
        <Skeleton height="120px" />
      ) : rows.length === 0 && editing !== NEW ? (
        <p className={styles.muted}>{kind === 'drivers' ? t.noDrivers : t.noTrucks}</p>
      ) : (
        <ul className={styles.closures}>
          {rows.map((row) =>
            editing === row.id ? (
              <li key={row.id}>{form}</li>
            ) : (
              <li key={row.id}>
                <span>
                  <strong className={kind === 'trucks' ? styles.mono : undefined}>
                    {row.primary}
                  </strong>
                  {row.secondary && (
                    <span className={kind === 'trucks' ? styles.mono : styles.muted}>
                      {row.secondary}
                    </span>
                  )}
                </span>
                <span className={styles.rowActions}>
                  <IconButton
                    icon="edit"
                    label={`${t.edit}: ${row.primary}`}
                    onClick={() => start(row)}
                  />
                  <IconButton
                    icon="trash"
                    label={`${t.delete}: ${row.primary}`}
                    loading={remove.isPending && remove.variables === row.id}
                    onClick={() =>
                      remove.mutate(row.id, { onSuccess: () => toast.show({ title: t.deleted }) })
                    }
                  />
                </span>
              </li>
            ),
          )}
        </ul>
      )}
    </Card>
  );
}

/** Zapisani kierowcy i lawety – wybierane jednym kliknięciem w formularzu nowej awizacji. */
export function FleetPage() {
  const drivers = useCarrierDrivers();
  const trucks = useCarrierTrucks();
  const driverRows = (drivers.data ?? []).map((d: DriverResponse) => ({
    id: d.id,
    primary: d.name,
    secondary: d.phone,
  }));
  const truckRows = (trucks.data ?? []).map((x: TruckResponse) => ({
    id: x.id,
    primary: x.truckPlate,
    secondary: x.trailerPlate ?? '',
  }));
  return (
    <div className={styles.page}>
      <PageHeader title={t.tabs.fleet} description={t.fleetLead} />
      <div className={styles.yardLayout}>
        <FleetList kind="drivers" rows={driverRows} loading={drivers.isPending} />
        <FleetList kind="trucks" rows={truckRows} loading={trucks.isPending} />
      </div>
    </div>
  );
}
