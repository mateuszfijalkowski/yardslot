import { zodResolver } from '@hookform/resolvers/zod';
import { loginRequestSchema } from '@yardslot/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import type { z } from 'zod';
import { useLogin, useMe } from '../../api/queries';
import { homeFor } from '../../app/navigation';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Alert, Card } from '../../components/ui/Feedback';
import { Field, Input } from '../../components/ui/Field';
import { pl } from '../../i18n/pl';
import styles from './AuthPages.module.scss';

type LoginForm = z.input<typeof loginRequestSchema>;

/** Tylko ścieżki wewnętrzne – ochrona przed otwartym przekierowaniem (`?next=https://…`). */
function safeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

export function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: me } = useMe();
  const login = useLogin();
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm, unknown, z.output<typeof loginRequestSchema>>({
    resolver: zodResolver(loginRequestSchema),
  });

  if (me) return <Navigate to={safeNext(params.get('next')) ?? homeFor(me)} replace />;

  const onSubmit = handleSubmit((values) => {
    login.mutate(values, {
      onSuccess: (session) => {
        void navigate(safeNext(params.get('next')) ?? homeFor(session.user), { replace: true });
      },
    });
  });

  return (
    <div className={styles.narrow}>
      <PageHeader title={pl.login.title} description={pl.login.lead} />
      <Card>
        <form className={styles.form} onSubmit={(e) => void onSubmit(e)} noValidate>
          {login.isError && <Alert tone="danger" role="alert" title={login.error.message} />}
          <Field label={pl.login.email} error={errors.email?.message} required>
            <Input type="email" autoComplete="username" inputMode="email" {...register('email')} />
          </Field>
          <Field label={pl.login.password} error={errors.password?.message} required>
            <div className={styles.passwordRow}>
              <Input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                {...register('password')}
              />
              <IconButton
                icon={showPassword ? 'eyeOff' : 'eye'}
                variant="secondary"
                label={showPassword ? pl.login.hidePassword : pl.login.showPassword}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              />
            </div>
          </Field>
          <Button
            type="submit"
            variant="primary"
            fullWidth
            loading={login.isPending}
            iconStart="user"
          >
            {pl.login.submit}
          </Button>
        </form>
      </Card>
      <p className={styles.hint}>
        {pl.login.guestHint} <Link to="/">{pl.nav.home}</Link>
      </p>
    </div>
  );
}
