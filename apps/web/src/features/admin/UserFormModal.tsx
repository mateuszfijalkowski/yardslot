import {
  type AdminUserResponse,
  createUserRequestSchema,
  updateUserRequestSchema,
  UserRole,
} from '@yardslot/shared';
import { useState } from 'react';
import { fieldIssues } from '../../api/client';
import {
  useCarriers,
  useCreateUser,
  useMe,
  useResetUserPassword,
  useUnlockUser,
  useUpdateUser,
} from '../../api/queries';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Choice';
import { Modal } from '../../components/ui/Dialog';
import { Alert } from '../../components/ui/Feedback';
import { Field, Input, Select } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import styles from './Admin.module.scss';
import { UserStateBadges } from './UserStateBadges';

const t = pl.admin;

interface FormState {
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  carrierCompanyId: string;
  isActive: boolean;
}

/** Nowe konto albo edycja istniejącego (z resetem hasła i odblokowaniem). */
export function UserFormModal({
  user,
  onClose,
  onPassword,
}: {
  user: AdminUserResponse | null;
  onClose: () => void;
  onPassword: (email: string, temporaryPassword: string) => void;
}) {
  const { data: me } = useMe();
  const carriers = useCarriers();
  const create = useCreateUser();
  const update = useUpdateUser();
  const reset = useResetUserPassword();
  const unlock = useUnlockUser();
  const toast = useToast();
  const isSelf = user !== null && user.id === me?.id;
  const [form, setForm] = useState<FormState>({
    email: user?.email ?? '',
    firstName: user?.firstName ?? '',
    lastName: user?.lastName ?? '',
    role: user?.role ?? UserRole.DISPATCHER,
    carrierCompanyId: user?.carrierCompany?.id ?? '',
    isActive: user?.isActive ?? true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mutation = user ? update : create;

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const showIssues = (issues: { path: string; message: string }[]) =>
    setErrors(Object.fromEntries(issues.map((i) => [i.path, i.message])));

  const submit = () => {
    const companyId = form.role === UserRole.CARRIER ? form.carrierCompanyId || null : null;
    if (!user) {
      const parsed = createUserRequestSchema.safeParse({
        email: form.email,
        firstName: form.firstName,
        lastName: form.lastName,
        role: form.role,
        carrierCompanyId: companyId,
      });
      if (!parsed.success) {
        showIssues(
          parsed.error.issues.map((i) => ({ path: String(i.path[0]), message: i.message })),
        );
        return;
      }
      create.mutate(parsed.data, {
        onSuccess: (res) => {
          toast.show({ title: t.created, description: res.user.email });
          onPassword(res.user.email, res.temporaryPassword);
          onClose();
        },
        onError: (error) => showIssues(fieldIssues(error)),
      });
      return;
    }
    const body = {
      ...(form.firstName !== user.firstName && { firstName: form.firstName }),
      ...(form.lastName !== user.lastName && { lastName: form.lastName }),
      ...(form.role !== user.role && { role: form.role }),
      ...(companyId !== (user.carrierCompany?.id ?? null) && { carrierCompanyId: companyId }),
      ...(form.isActive !== user.isActive && { isActive: form.isActive }),
    };
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    const parsed = updateUserRequestSchema.safeParse(body);
    if (!parsed.success) {
      showIssues(parsed.error.issues.map((i) => ({ path: String(i.path[0]), message: i.message })));
      return;
    }
    update.mutate(
      { id: user.id, body: parsed.data },
      {
        onSuccess: () => {
          toast.show({ title: t.saved, description: user.email });
          onClose();
        },
        onError: (error) => showIssues(fieldIssues(error)),
      },
    );
  };

  const resetPassword = () => {
    if (!user) return;
    reset.mutate(user.id, {
      onSuccess: (res) => {
        onPassword(res.user.email, res.temporaryPassword);
        onClose();
      },
    });
  };

  const unlockUser = () => {
    if (!user) return;
    unlock.mutate(user.id, {
      onSuccess: () => toast.show({ title: t.unlocked, description: user.email }),
    });
  };

  const serverError =
    mutation.isError && fieldIssues(mutation.error).length === 0 ? mutation.error.message : null;

  return (
    <Modal
      open
      onClose={onClose}
      title={user ? t.editUser : t.newUser}
      description={user ? user.email : t.usersLead}
      footer={
        <>
          <Button onClick={onClose}>{pl.appointment.actions.back}</Button>
          <Button variant="primary" loading={mutation.isPending} onClick={submit}>
            {user ? t.save : t.create}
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
        {user && <UserStateBadges user={user} />}
        {!user && (
          <Field label={t.fields.email} error={errors['email']} required>
            <Input
              type="email"
              autoComplete="off"
              value={form.email}
              onChange={(e) => set('email', e.target.value)}
            />
          </Field>
        )}
        <div className={styles.grid2}>
          <Field label={t.fields.firstName} error={errors['firstName']} required>
            <Input value={form.firstName} onChange={(e) => set('firstName', e.target.value)} />
          </Field>
          <Field label={t.fields.lastName} error={errors['lastName']} required>
            <Input value={form.lastName} onChange={(e) => set('lastName', e.target.value)} />
          </Field>
        </div>
        <Field label={t.fields.role} error={errors['role']} hint={isSelf ? t.selfHint : undefined}>
          <Select
            value={form.role}
            disabled={isSelf}
            onChange={(e) => set('role', e.target.value as UserRole)}
          >
            {Object.values(UserRole).map((r) => (
              <option key={r} value={r}>
                {pl.roles[r]}
              </option>
            ))}
          </Select>
        </Field>
        {form.role === UserRole.CARRIER && (
          <Field label={t.fields.company} error={errors['carrierCompanyId']} required>
            <Select
              value={form.carrierCompanyId}
              onChange={(e) => set('carrierCompanyId', e.target.value)}
            >
              <option value="">{t.pickCompany}</option>
              {(carriers.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {user && (
          <Checkbox
            label={t.activeLabel}
            checked={form.isActive}
            disabled={isSelf}
            onChange={(e) => set('isActive', e.target.checked)}
          />
        )}
        {user && (
          <div className={styles.inlineActions}>
            <Button size="sm" iconStart="key" loading={reset.isPending} onClick={resetPassword}>
              {t.resetPassword}
            </Button>
            {user.lockedUntil && (
              <Button size="sm" iconStart="lock" loading={unlock.isPending} onClick={unlockUser}>
                {t.unlock}
              </Button>
            )}
          </div>
        )}
        {/* Enter w polu formularza zapisuje (przycisk w stopce okna jest poza <form>). */}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
