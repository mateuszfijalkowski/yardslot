import type { SlotConflictDetails } from '@yardslot/shared';
import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiError, fieldIssues } from '../../api/client';
import { useCreateGuestAppointment, usePublicYard, useSlots } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/Choice';
import { cx } from '../../components/ui/cx';
import { Alert, Card } from '../../components/ui/Feedback';
import { Field, Input, Textarea } from '../../components/ui/Field';
import { pl } from '../../i18n/pl';
import {
  addLocalDays,
  formatDateLong,
  formatRange,
  formatTime,
  localDate,
  todayLocal,
} from '../../lib/time';
import { SlotList } from '../public/SlotList';
import { VehicleCountStepper } from '../public/VehicleCountStepper';
import {
  type BookingFormValues,
  bookingResolver,
  EMPTY_VALUES,
  fieldForPath,
  STEP_FIELDS,
  stepOfField,
  toRequest,
} from './booking-form';
import styles from './BookingPage.module.scss';
import { saveConfirmation } from './confirmation-storage';
import { VinListField } from './VinListField';

const t = pl.booking;
const LAST_STEP = STEP_FIELDS.length - 1;

/** Rezerwacja gościa w 5 krokach: termin → laweta i kierowca → dokument i VIN-y → kontakt → podsumowanie. */
export function BookingPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const yard = usePublicYard();
  const create = useCreateGuestAppointment();
  const [step, setStep] = useState(0);
  const [conflict, setConflict] = useState<{
    message: string;
    details: SlotConflictDetails;
  } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  /**
   * „Wyślij” jest aktywny dopiero chwilę po wejściu na podsumowanie – na telefonach dotknięcie
   * „Dalej” trafiało w pojawiający się w tym samym miejscu przycisk wysyłki.
   */
  const [readyStep, setReadyStep] = useState<number | null>(null);
  const submitReady = readyStep === step;

  const initialStart = params.get('start') ?? '';
  const form = useForm<BookingFormValues>({
    resolver: bookingResolver,
    mode: 'onTouched',
    defaultValues: {
      ...EMPTY_VALUES,
      type: params.get('typ') === 'PICKUP' ? 'PICKUP' : 'DELIVERY',
      vehicleCount: Math.max(1, Number(params.get('auta')) || 1),
      startAt: initialStart,
      date: initialStart ? localDate(initialStart) : todayLocal(),
    },
  });
  const { register, control, setValue, trigger, handleSubmit, setError, formState } = form;
  const { errors } = formState;
  const values = useWatch({ control }) as BookingFormValues;
  const tz = yard.data?.timezone;

  // Wolne godziny dla dnia z formularza; w podsumowaniu odświeżane co 20 s („na żywo” do czasu SSE).
  const slots = useSlots(values.date || null, values.vehicleCount, {
    ...(step === LAST_STEP && { refetchInterval: 20_000 }),
  });
  const slotTaken =
    step === LAST_STEP &&
    slots.isSuccess &&
    values.startAt !== '' &&
    !slots.data.slots.some((s) => s.startAt === values.startAt);

  // Po zmianie kroku fokus na nagłówek kroku – czytnik ekranu ogłasza, gdzie jesteśmy.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (step !== LAST_STEP) return;
    const timer = window.setTimeout(() => setReadyStep(step), 400);
    return () => window.clearTimeout(timer);
  }, [step]);

  const goNext = async () => {
    const ok = await trigger([...STEP_FIELDS[step]!], {
      shouldFocus: true,
    });
    if (ok) setStep((s) => Math.min(s + 1, LAST_STEP));
  };

  const pickSlot = (startAt: string) => {
    setValue('startAt', startAt, { shouldValidate: true });
    setValue('date', localDate(startAt, tz));
    setConflict(null);
  };

  const submit = handleSubmit(
    (formValues) => {
      setConflict(null);
      create.mutate(toRequest(formValues), {
        onSuccess: (result) => {
          saveConfirmation({
            ...result,
            companyName: formValues.companyName,
            contactEmail: formValues.contactEmail.trim().toLowerCase(),
          });
          void navigate('/potwierdzenie', { replace: true });
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'SLOT_UNAVAILABLE') {
            setConflict({ message: error.message, details: error.details as SlotConflictDetails });
            return;
          }
          const issues = fieldIssues(error);
          let firstStep = LAST_STEP;
          for (const issue of issues) {
            const field = fieldForPath(issue.path);
            if (!field) continue;
            setError(field, { message: issue.message });
            firstStep = Math.min(firstStep, stepOfField(field));
          }
          if (issues.length > 0) setStep(firstStep);
        },
      });
    },
    (formErrors) => {
      const first = Object.keys(formErrors)[0];
      if (first) setStep(stepOfField(first));
    },
  );

  const maxVehicles = yard.data?.maxVehiclesPerAppointment ?? 10;
  const today = todayLocal(tz);
  const lastDay = addLocalDays(today, yard.data?.bookingHorizonDays ?? 21);
  const onSubmit = (event: React.FormEvent) => {
    if (step !== LAST_STEP || !submitReady) {
      event.preventDefault();
      return;
    }
    void submit(event);
  };

  const generalError =
    create.isError && !conflict && fieldIssues(create.error).length === 0
      ? create.error.message
      : null;

  return (
    <div className={styles.page}>
      <PageHeader title={t.title} />

      <ol className={styles.steps} aria-label={t.stepOf(step + 1, STEP_FIELDS.length)}>
        {t.steps.map((label, index) => (
          <li
            key={label}
            className={cx(
              styles.step,
              index === step && styles.current,
              index < step && styles.done,
            )}
            aria-current={index === step ? 'step' : undefined}
          >
            {index < step ? (
              <button type="button" className={styles.stepButton} onClick={() => setStep(index)}>
                <span className={styles.stepNumber}>{index + 1}</span>
                <span className={styles.stepLabel}>{label}</span>
              </button>
            ) : (
              <span className={styles.stepButton}>
                <span className={styles.stepNumber}>{index + 1}</span>
                <span className={styles.stepLabel}>{label}</span>
              </span>
            )}
          </li>
        ))}
      </ol>

      <form onSubmit={onSubmit} noValidate className={styles.form}>
        <Card>
          <h2 ref={headingRef} tabIndex={-1} className={styles.stepTitle}>
            <span className={styles.stepCounter}>{t.stepOf(step + 1, STEP_FIELDS.length)}</span>
            {t.steps[step]}
          </h2>

          {step === 0 && (
            <div className={styles.fields}>
              <SegmentedControl
                legend={pl.publicCalendar.type}
                hideLegend={false}
                value={values.type}
                onChange={(value) => setValue('type', value)}
                options={[
                  { value: 'DELIVERY', label: pl.appointmentType.DELIVERY, icon: 'delivery' },
                  { value: 'PICKUP', label: pl.appointmentType.PICKUP, icon: 'pickup' },
                ]}
              />
              <VehicleCountStepper
                value={values.vehicleCount}
                max={maxVehicles}
                onChange={(value) => {
                  setValue('vehicleCount', value);
                  setValue('startAt', ''); // inny czas obsługi → inne wolne godziny
                }}
              />
              <Field label={t.date} required>
                <Input
                  type="date"
                  min={today}
                  max={lastDay}
                  {...register('date', {
                    onChange: () => setValue('startAt', ''),
                  })}
                />
              </Field>
              <fieldset className={styles.slotFieldset}>
                <legend className={styles.legend}>
                  {t.slot}
                  {values.date && (
                    <span className={styles.muted}> – {formatDateLong(values.date)}</span>
                  )}
                </legend>
                {values.date ? (
                  <SlotList
                    query={slots}
                    timezone={tz}
                    onPick={pickSlot}
                    selected={values.startAt}
                  />
                ) : (
                  <p className={styles.muted}>{pl.publicCalendar.pickDay}</p>
                )}
                {errors.startAt && (
                  <p className={styles.error} role="alert">
                    {errors.startAt.message}
                  </p>
                )}
              </fieldset>
            </div>
          )}

          {step === 1 && (
            <div className={styles.grid}>
              <Field label={t.truckPlate} error={errors.truckPlate?.message} required>
                <Input mono autoComplete="off" {...register('truckPlate')} />
              </Field>
              <Field label={t.trailerPlate} error={errors.trailerPlate?.message} optional>
                <Input mono autoComplete="off" {...register('trailerPlate')} />
              </Field>
              <Field
                label={t.driverName}
                hint={t.driverHint}
                error={errors.driverName?.message}
                optional
              >
                <Input autoComplete="name" {...register('driverName')} />
              </Field>
              <Field label={t.driverPhone} error={errors.driverPhone?.message} optional>
                <Input type="tel" autoComplete="tel" inputMode="tel" {...register('driverPhone')} />
              </Field>
            </div>
          )}

          {step === 2 && (
            <div className={styles.fields}>
              <Field label={t.documentNumber} error={errors.documentNumber?.message} required>
                <Input autoComplete="off" {...register('documentNumber')} />
              </Field>
              <VinListField
                value={values.vinText}
                registration={register('vinText')}
                expected={values.vehicleCount}
                required={values.type === 'PICKUP'}
                error={errors.vinText?.message}
              />
            </div>
          )}

          {step === 3 && (
            <div className={styles.grid}>
              <Field label={t.contactName} error={errors.contactName?.message} required>
                <Input autoComplete="name" {...register('contactName')} />
              </Field>
              <Field
                label={t.contactEmail}
                hint={t.contactEmailHint}
                error={errors.contactEmail?.message}
                required
              >
                <Input
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  {...register('contactEmail')}
                />
              </Field>
              <Field
                label={t.companyName}
                error={errors.companyName?.message}
                required
                className={styles.wide}
              >
                <Input autoComplete="organization" {...register('companyName')} />
              </Field>
              <Field
                label={t.carrierNote}
                error={errors.carrierNote?.message}
                optional
                className={styles.wide}
              >
                <Textarea {...register('carrierNote')} />
              </Field>
              {/* Honeypot: niewidoczne dla ludzi, czytników ekranu i klawiatury. */}
              <div className={styles.honeypot} aria-hidden="true">
                <label>
                  {t.honeypot}
                  <input type="text" tabIndex={-1} autoComplete="off" {...register('website')} />
                </label>
              </div>
            </div>
          )}

          {step === LAST_STEP && (
            <div className={styles.fields}>
              <p className={styles.muted}>{t.summary}</p>
              {conflict && (
                <Alert tone="danger" role="alert" title={conflict.message}>
                  {conflict.details.suggestions.length > 0 && (
                    <>
                      <p>{t.conflictPick}</p>
                      <div className={styles.suggestions}>
                        {conflict.details.suggestions.map((s) => (
                          <Button
                            key={s.startAt}
                            size="sm"
                            variant="secondary"
                            onClick={() => pickSlot(s.startAt)}
                          >
                            {formatRange(s.startAt, s.endAt, tz)}
                          </Button>
                        ))}
                      </div>
                    </>
                  )}
                </Alert>
              )}
              {!conflict && slotTaken && (
                <Alert tone="warning" role="alert" title={t.slotTaken}>
                  <SlotList
                    query={slots}
                    timezone={tz}
                    onPick={pickSlot}
                    selected={values.startAt}
                  />
                </Alert>
              )}
              {generalError && <Alert tone="danger" role="alert" title={generalError} />}
              <Summary values={values} timezone={tz} onEdit={setStep} />
            </div>
          )}

          <div className={styles.navButtons}>
            {step > 0 ? (
              <Button iconStart="chevronLeft" onClick={() => setStep((s) => s - 1)}>
                {t.back}
              </Button>
            ) : (
              <Link to="/" className={styles.cancelLink}>
                {pl.nav.home}
              </Link>
            )}
            {step < LAST_STEP ? (
              <Button
                key="next"
                variant="primary"
                iconEnd="chevronRight"
                onClick={() => void goNext()}
              >
                {t.next}
              </Button>
            ) : (
              // Osobny element (key) – dotknięcie „Dalej” nie może trafić w „Wyślij”, który pojawia się
              // w tym samym miejscu (na telefonach ten sam gest wysyłał formularz).
              <Button
                key="submit"
                type="submit"
                variant="primary"
                iconStart="check"
                disabled={!submitReady}
                loading={create.isPending}
              >
                {t.submit}
              </Button>
            )}
          </div>
        </Card>
      </form>
    </div>
  );
}

/** Rejestracja tak, jak zapisze ją serwer (wielkie litery, bez spacji i myślników). */
const plate = (value: string) => value.replace(/[\s-]+/g, '').toUpperCase() || '—';

function Summary({
  values,
  timezone,
  onEdit,
}: {
  values: BookingFormValues;
  timezone: string | undefined;
  onEdit: (step: number) => void;
}) {
  const vins = values.vinText
    .split(/[\n\r,;]+/)
    .map((v) => v.trim())
    .filter(Boolean);
  const rows: { step: number; items: [string, string][] }[] = [
    {
      step: 0,
      items: [
        [pl.appointment.fields.type, pl.appointmentType[values.type]],
        [pl.appointment.fields.vehicles, pl.format.vehicles(values.vehicleCount)],
        [
          pl.appointment.fields.term,
          values.startAt
            ? `${formatDateLong(values.startAt, timezone)}, ${formatTime(values.startAt, timezone)}`
            : '—',
        ],
      ],
    },
    {
      step: 1,
      items: [
        [pl.appointment.fields.truck, plate(values.truckPlate)],
        [pl.appointment.fields.trailer, plate(values.trailerPlate)],
        [
          pl.appointment.fields.driver,
          [values.driverName, values.driverPhone].filter(Boolean).join(', ') || '—',
        ],
      ],
    },
    {
      step: 2,
      items: [
        [pl.appointment.fields.document, values.documentNumber || '—'],
        [
          pl.appointment.fields.vins,
          vins.length ? vins.join(', ').toUpperCase() : pl.appointment.fields.noVins,
        ],
      ],
    },
    {
      step: 3,
      items: [
        [pl.appointment.fields.contact, `${values.contactName}, ${values.contactEmail}`],
        [pl.appointment.fields.company, values.companyName],
        [pl.appointment.fields.carrierNote, values.carrierNote || '—'],
      ],
    },
  ];
  return (
    <div className={styles.summary}>
      {rows.map((group) => (
        <section key={group.step} className={styles.summaryGroup} aria-label={t.steps[group.step]}>
          <div className={styles.summaryHead}>
            <h3>{t.steps[group.step]}</h3>
            <Button size="sm" variant="ghost" iconStart="edit" onClick={() => onEdit(group.step)}>
              {t.edit}
            </Button>
          </div>
          <dl className={styles.dl}>
            {group.items.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
