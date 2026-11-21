import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Link } from 'react-router';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/names';
import styles from './Button.module.scss';
import { cx } from './cx';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconStart?: IconName;
  iconEnd?: IconName;
  /** Operacja w toku: blokuje kliknięcia (`aria-disabled`), pokazuje spinner, ustawia `aria-busy`. */
  loading?: boolean;
  fullWidth?: boolean;
  ref?: Ref<HTMLButtonElement>;
  children?: ReactNode;
}

const ICON_SIZE: Record<ButtonSize, number> = { sm: 18, md: 20, lg: 26 };

export function Button({
  variant = 'secondary',
  size = 'md',
  iconStart,
  iconEnd,
  loading = false,
  fullWidth = false,
  disabled,
  className,
  type = 'button',
  onClick,
  children,
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        styles.button,
        styles[variant],
        styles[size],
        fullWidth && styles.fullWidth,
        className,
      )}
      disabled={disabled}
      // Przy ładowaniu nie używamy `disabled`, żeby nie gubić focusu klawiatury.
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick}
      {...rest}
    >
      {loading ? (
        <Spinner size={ICON_SIZE[size] - 2} />
      ) : (
        iconStart && <Icon name={iconStart} size={ICON_SIZE[size]} />
      )}
      {children}
      {iconEnd && !loading && <Icon name={iconEnd} size={ICON_SIZE[size]} />}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonProps, 'iconStart' | 'iconEnd' | 'children'> {
  icon: IconName;
  /** Wymagana nazwa dostępna – przycisk bez tekstu. */
  label: string;
}

export function IconButton({
  icon,
  label,
  size = 'md',
  variant = 'ghost',
  className,
  ...rest
}: IconButtonProps) {
  return (
    <Button
      {...rest}
      size={size}
      variant={variant}
      className={cx(styles.iconOnly, className)}
      aria-label={label}
      title={label}
    >
      <Icon name={icon} size={ICON_SIZE[size]} />
    </Button>
  );
}

export interface LinkButtonProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  /** Adres w aplikacji (nawigacja routera) – albo `href` dla zasobu spoza SPA (np. plik .ics). */
  to?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconStart?: IconName;
  fullWidth?: boolean;
  children?: ReactNode;
}

/** Link wyglądający jak przycisk – dla nawigacji i pobierania plików (semantycznie to link). */
export function LinkButton({
  to,
  variant = 'secondary',
  size = 'md',
  iconStart,
  fullWidth = false,
  className,
  children,
  ...rest
}: LinkButtonProps) {
  const classes = cx(
    styles.button,
    styles[variant],
    styles[size],
    fullWidth && styles.fullWidth,
    className,
  );
  const content = (
    <>
      {iconStart && <Icon name={iconStart} size={ICON_SIZE[size]} />}
      {children}
    </>
  );
  return to ? (
    <Link to={to} className={classes} {...rest}>
      {content}
    </Link>
  ) : (
    <a className={classes} {...rest}>
      {content}
    </a>
  );
}
