import {
  type CarrierCompanyResponse,
  createCarrierCompanyRequestSchema,
  updateCarrierCompanyRequestSchema,
} from '@yardslot/shared';
import { useState } from 'react';
import { fieldIssues } from '../../api/client';
import { useSaveCarrierCompany } from '../../api/queries';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Dialog';
import { Alert } from '../../components/ui/Feedback';
import { Field, Input, Select, Textarea } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import styles from './Admin.module.scss';
import { EligibilityBadge } from './EligibilityBadge';

const t = pl.admin;
const f = t.carrierFields;

interface FormState {
  name: string;
  nip: string;
  status: 'ACTIVE' | 'SUSPENDED';
  contractValidUntil: string;
  ocpInsurer: string;
  ocpPolicyNumber: string;
  ocpSumInsured: string;
  ocpValidUntil: string;
  contactEmail: string;
  phone: string;
  notes: string;
}

const toForm = (c: CarrierCompanyResponse | null): FormState => ({
  name: c?.name ?? '',
  nip: c?.nip ?? '',
  status: c?.status ?? 'ACTIVE',
  contractValidUntil: c?.contractValidUntil ?? '',
  ocpInsurer: c?.ocpInsurer ?? '',
  ocpPolicyNumber: c?.ocpPolicyNumber ?? '',
  ocpSumInsured: c ? String(c.ocpSumInsured) : '',
  ocpValidUntil: c?.ocpValidUntil ?? '',
  contactEmail: c?.contactEmail ?? '',
  phone: c?.phone ?? '',
  notes: c?.notes ?? '',
});

const toBody = (s: FormState) => ({
  ...s,
  ocpSumInsured: s.ocpSumInsured.trim() === '' ? Number.NaN : Number(s.ocpSumInsured),
  notes: s.notes.trim() === '' ? undefined : s.notes,
});

/** Nowa firma albo edycja (umowa, OCP, zawieszenie). Zmiana dat od razu zmienia ocenę rezerwacji. */
export function CarrierFormModal({
  company,
  onClose,
}: {
  company: CarrierCompanyResponse | null;
  onClose: () => void;
}) {
  const [start] = useState(() => toForm(company));
  const [form, setForm] = useState(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useSaveCarrierCompany();
  const toast = useToast();

  const set = (key: keyof FormState) => (e: { target: { value: string } }) =>
    setForm((s) => ({ ...s, [key]: e.target.value }));

  const submit = () => {
    const full = toBody(form);
    const body = company
      ? Object.fromEntries(
          Object.entries(full).filter(
            ([k]) => form[k as keyof FormState] !== start[k as keyof FormState],
          ),
        )
      : full;
    if (company && Object.keys(body).length === 0) {
      onClose();
      return;
    }
    const parsed = (
      company ? updateCarrierCompanyRequestSchema : createCarrierCompanyRequestSchema
    ).safeParse(body);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    save.mutate(
      { ...(company && { id: company.id }), body: parsed.data },
      {
        onSuccess: (saved) => {
          toast.show({ title: t.carrierSaved, description: saved.name });
          onClose();
        },
        onError: (error) =>
          setErrors(Object.fromEntries(fieldIssues(error).map((i) => [i.path, i.message]))),
      },
    );
  };

  const serverError =
    save.isError && fieldIssues(save.error).length === 0 ? save.error.message : null;

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={company ? t.editCarrier : t.newCarrier}
      description={company?.name}
      footer={
        <>
          <Button onClick={onClose}>{pl.appointment.actions.back}</Button>
          <Button variant="primary" loading={save.isPending} onClick={submit}>
            {t.save}
          </Button>
        </>
      }
    >
      <form
        className={styles.modalForm}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        noValidate
      >
        {serverError && <Alert tone="danger" role="alert" title={serverError} />}
        {company && <EligibilityBadge company={company} />}
        <div className={styles.grid2}>
          <Field label={f.name} error={errors['name']} required>
            <Input value={form.name} onChange={set('name')} />
          </Field>
          <Field label={f.nip} error={errors['nip']} required>
            <Input mono inputMode="numeric" value={form.nip} onChange={set('nip')} />
          </Field>
          <Field label={f.status} error={errors['status']}>
            <Select value={form.status} onChange={set('status')}>
              <option value="ACTIVE">{pl.carrierPanel.companyStatus.ACTIVE}</option>
              <option value="SUSPENDED">{pl.carrierPanel.companyStatus.SUSPENDED}</option>
            </Select>
          </Field>
          <Field label={f.contract} error={errors['contractValidUntil']} required>
            <Input
              type="date"
              value={form.contractValidUntil}
              onChange={set('contractValidUntil')}
            />
          </Field>
          <Field label={f.ocpInsurer} error={errors['ocpInsurer']} required>
            <Input value={form.ocpInsurer} onChange={set('ocpInsurer')} />
          </Field>
          <Field label={f.ocpPolicy} error={errors['ocpPolicyNumber']} required>
            <Input mono value={form.ocpPolicyNumber} onChange={set('ocpPolicyNumber')} />
          </Field>
          <Field label={f.ocpSum} error={errors['ocpSumInsured']} required>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              value={form.ocpSumInsured}
              onChange={set('ocpSumInsured')}
            />
          </Field>
          <Field label={f.ocpValid} error={errors['ocpValidUntil']} required>
            <Input type="date" value={form.ocpValidUntil} onChange={set('ocpValidUntil')} />
          </Field>
          <Field label={f.email} error={errors['contactEmail']} required>
            <Input type="email" value={form.contactEmail} onChange={set('contactEmail')} />
          </Field>
          <Field label={f.phone} error={errors['phone']} required>
            <Input type="tel" value={form.phone} onChange={set('phone')} />
          </Field>
        </div>
        <Field label={f.notes} error={errors['notes']} optional>
          <Textarea value={form.notes} onChange={set('notes')} />
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
