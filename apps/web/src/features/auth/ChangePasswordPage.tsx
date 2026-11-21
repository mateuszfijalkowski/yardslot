import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordRequestSchema } from '@yardslot/shared';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { fieldIssues } from '../../api/client';
import { useChangePassword, useMe } from '../../api/queries';
import { homeFor } from '../../app/navigation';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Alert, Card } from '../../components/ui/Feedback';
import { Field, Input } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import { pl } from '../../i18n/pl';
import styles from './AuthPages.module.scss';

/** Schemat formularza = schemat API + powtórzenie hasła (sprawdzane tylko w UI). */
const formSchema = changePasswordRequestSchema
  .and(z.object({ repeat: z.string() }))
  .refine((v) => v.newPassword === v.repeat, { path: ['repeat'], message: pl.password.mismatch });
type FormValues = z.input<typeof formSchema>;

export function ChangePasswordPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const change = useChangePassword();
  const { data: user } = useMe();
  const forced = user?.mustChangePassword ?? false;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema) });

  const onSubmit = handleSubmit(({ currentPassword, newPassword }) => {
    change.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          toast.show({ title: pl.password.changed });
          // Po wymuszonej zmianie – do widoku startowego roli (powrót „wstecz” prowadziłby do logowania).
          if (forced && user) void navigate(homeFor(user), { replace: true });
          else void navigate(-1);
        },
        onError: (error) => {
          // Błędy pól z serwera (np. złe obecne hasło) przy właściwych polach.
          for (const issue of fieldIssues(error)) {
            if (issue.path === 'currentPassword' || issue.path === 'newPassword') {
              setError(issue.path, { message: issue.message });
            }
          }
        },
      },
    );
  });

  const serverError = change.isError && fieldIssues(change.error).length === 0;

  return (
    <div className={styles.narrow}>
      <PageHeader
        title={forced ? pl.password.forcedTitle : pl.password.title}
        description={pl.password.hint}
      />
      {forced && <Alert tone="warning" role="status" title={pl.password.forced} />}
      <Card>
        <form className={styles.form} onSubmit={(e) => void onSubmit(e)} noValidate>
          {serverError && <Alert tone="danger" role="alert" title={change.error.message} />}
          <Field
            label={forced ? pl.password.currentTemporary : pl.password.current}
            error={errors.currentPassword?.message}
            required
          >
            <Input
              type="password"
              autoComplete="current-password"
              {...register('currentPassword')}
            />
          </Field>
          <Field label={pl.password.next} error={errors.newPassword?.message} required>
            <Input type="password" autoComplete="new-password" {...register('newPassword')} />
          </Field>
          <Field label={pl.password.repeat} error={errors.repeat?.message} required>
            <Input type="password" autoComplete="new-password" {...register('repeat')} />
          </Field>
          <Button type="submit" variant="primary" loading={change.isPending} fullWidth>
            {pl.password.submit}
          </Button>
        </form>
      </Card>
    </div>
  );
}
