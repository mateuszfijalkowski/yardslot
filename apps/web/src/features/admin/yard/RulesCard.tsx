import {
  SLOT_GRANULARITIES,
  type UpdateYardRequest,
  updateYardRequestSchema,
  type YardResponse,
  yardRulesSchema,
} from '@yardslot/shared';
import { useState } from 'react';
import { fieldIssues } from '../../../api/client';
import { useUpdateYard } from '../../../api/queries';
import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Choice';
import { Alert, Card } from '../../../components/ui/Feedback';
import { Field, Input, Select } from '../../../components/ui/Field';
import { useToast } from '../../../components/ui/toast-context';
import { pl } from '../../../i18n/pl';
import styles from '../Admin.module.scss';

const t = pl.admin;
type Rules = YardResponse['rules'];
type RuleKey = keyof Rules;
/** Reguły liczbowe (pola tekstowe); `requireDispatcherApproval` – osobny przełącznik. */
type NumberRuleKey = Exclude<RuleKey, 'requireDispatcherApproval'>;

/** Pola liczbowe formularza (kolejność = kolejność w UI); `nullable` – puste pole = brak limitu. */
const NUMBER_FIELDS: { key: NumberRuleKey; nullable?: boolean; hint?: string }[] = [
  { key: 'maxConcurrentTrucks', nullable: true, hint: t.rules.maxConcurrentTrucksHint },
  { key: 'baseHandlingMinutes' },
  { key: 'minutesPerVehicle', nullable: true },
  { key: 'maxVehiclesPerAppointment' },
  { key: 'bookingHorizonDays' },
  { key: 'minLeadTimeHours' },
  { key: 'cancellationCutoffHours' },
  { key: 'lateToleranceMinutes' },
  { key: 'noShowAfterMinutes' },
  { key: 'personalDataRetentionDays' },
];

type FormState = Record<NumberRuleKey, string>;

const toForm = ({ requireDispatcherApproval: _approval, ...rules }: Rules): FormState =>
  Object.fromEntries(
    Object.entries(rules).map(([k, v]) => [k, v === null ? '' : String(v)]),
  ) as FormState;

const parseValue = (raw: string, nullable: boolean) =>
  raw.trim() === '' ? (nullable ? null : Number.NaN) : Number(raw);

/** Reguły rezerwacji z podglądem czasu obsługi (1 auto i maksimum aut). */
export function RulesCard({ yard }: { yard: YardResponse }) {
  const [form, setForm] = useState(() => toForm(yard.rules));
  const [approval, setApproval] = useState(yard.rules.requireDispatcherApproval);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const update = useUpdateYard();
  const toast = useToast();

  const values = {
    ...Object.fromEntries(
      Object.entries(form).map(([k, raw]) => [
        k,
        parseValue(raw, NUMBER_FIELDS.find((f) => f.key === k)?.nullable ?? false),
      ]),
    ),
    requireDispatcherApproval: approval,
  } as Rules;

  const base = values.baseHandlingMinutes;
  const per = values.minutesPerVehicle ?? 0;
  const maxCars = values.maxVehiclesPerAppointment;
  const preview =
    Number.isFinite(base) && Number.isFinite(per) && Number.isFinite(maxCars)
      ? t.handlingPreview(base + per, base + per * maxCars, maxCars)
      : null;

  const save = () => {
    const parsedRules = yardRulesSchema.safeParse(values);
    if (!parsedRules.success) {
      setErrors(
        Object.fromEntries(parsedRules.error.issues.map((i) => [String(i.path[0]), i.message])),
      );
      return;
    }
    const changed = Object.fromEntries(
      Object.entries(parsedRules.data).filter(([k, v]) => yard.rules[k as RuleKey] !== v),
    );
    if (Object.keys(changed).length === 0) return;
    const body: UpdateYardRequest = updateYardRequestSchema.parse({ rules: changed });
    setErrors({});
    update.mutate(
      { yardId: yard.id, body },
      {
        onSuccess: (next) => {
          setForm(toForm(next.rules));
          setApproval(next.rules.requireDispatcherApproval);
          toast.show({ title: t.rulesSaved });
        },
        onError: (error) =>
          setErrors(
            Object.fromEntries(
              fieldIssues(error).map((i) => [i.path.replace(/^rules\./, ''), i.message]),
            ),
          ),
      },
    );
  };

  const serverError =
    update.isError && fieldIssues(update.error).length === 0 ? update.error.message : null;

  return (
    <Card title={t.rulesTitle} headingLevel={2}>
      <form
        className={styles.modalForm}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        noValidate
      >
        {serverError && <Alert tone="danger" role="alert" title={serverError} />}
        <div className={styles.rulesGrid}>
          <Field label={t.rules.slotGranularityMinutes} error={errors['slotGranularityMinutes']}>
            <Select
              value={form.slotGranularityMinutes}
              onChange={(e) => setForm((f) => ({ ...f, slotGranularityMinutes: e.target.value }))}
            >
              {SLOT_GRANULARITIES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </Select>
          </Field>
          {NUMBER_FIELDS.map(({ key, nullable, hint }) => (
            <Field
              key={key}
              label={t.rules[key]}
              hint={hint}
              error={errors[key]}
              optional={nullable ?? false}
            >
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={form[key]}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
              />
            </Field>
          ))}
        </div>
        <div className={styles.approvalRule}>
          <Checkbox
            label={t.rules.requireDispatcherApproval}
            checked={approval}
            onChange={(e) => setApproval(e.target.checked)}
            aria-describedby="approval-hint"
          />
          <p id="approval-hint" className={styles.preview}>
            {t.rules.requireDispatcherApprovalHint}
          </p>
        </div>
        {preview && (
          <p className={styles.preview} aria-live="polite">
            {preview}
          </p>
        )}
        <div className={styles.cardActions}>
          <Button type="submit" variant="primary" loading={update.isPending}>
            {t.saveRules}
          </Button>
        </div>
      </form>
    </Card>
  );
}
