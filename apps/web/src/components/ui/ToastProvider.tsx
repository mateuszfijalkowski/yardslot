import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { pl } from '../../i18n/pl';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/names';
import { IconButton } from './Button';
import { cx } from './cx';
import {
  ToastContext,
  type ToastOptions,
  ToastOutletContext,
  type RegisterToastOutlet,
} from './toast-context';
import styles from './Toast.module.scss';

interface ToastItem extends Required<Pick<ToastOptions, 'title' | 'tone' | 'duration'>> {
  id: number;
  description?: string;
}

const ICONS: Record<ToastItem['tone'], IconName> = {
  success: 'checkCircle',
  info: 'info',
  warning: 'warning',
  danger: 'error',
};

/**
 * Powiadomienia po akcjach. Region `aria-live` istnieje od początku (inaczej czytniki ekranu
 * nie ogłoszą pierwszego komunikatu). Pojedyncze toasty nie mają własnej roli live – unikamy
 * podwójnego ogłaszania (zagnieżdżone regiony live). Gdy otwarte jest okno modalne, toasty trafiają
 * do jego gniazda (`ToastOutlet`) – inaczej zasłaniałoby je okno (warstwa top layer).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const [outlets, setOutlets] = useState<HTMLElement[]>([]);

  const register = useCallback<RegisterToastOutlet>((node) => {
    setOutlets((list) => [...list, node]);
    return () => setOutlets((list) => list.filter((n) => n !== node));
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const show = useCallback((options: ToastOptions) => {
    const tone = options.tone ?? 'success';
    const item: ToastItem = {
      id: nextId.current++,
      title: options.title,
      tone,
      duration: options.duration ?? (tone === 'danger' ? 8000 : 5000),
      ...(options.description !== undefined && { description: options.description }),
    };
    setToasts((list) => [...list.slice(-3), item]);
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  const items = toasts.map((toast) => <Toast key={toast.id} toast={toast} onDismiss={dismiss} />);
  const outlet = outlets.at(-1);

  return (
    <ToastContext.Provider value={api}>
      <ToastOutletContext.Provider value={register}>
        {children}
        <div
          className={styles.region}
          role="region"
          aria-label={pl.ui.notifications}
          aria-live="polite"
        >
          {!outlet && items}
        </div>
        {outlet && createPortal(items, outlet)}
      </ToastOutletContext.Provider>
    </ToastContext.Provider>
  );
}

/** Gniazdo powiadomień w oknie modalnym (region live istnieje od otwarcia okna). */
export function ToastOutlet() {
  const register = useContext(ToastOutletContext);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!register || !ref.current) return;
    return register(ref.current);
  }, [register]);
  return (
    <div
      ref={ref}
      className={styles.region}
      role="region"
      aria-label={pl.ui.notifications}
      aria-live="polite"
    />
  );
}

function Toast({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), toast.duration);
    return () => window.clearTimeout(timer);
  }, [toast.id, toast.duration, onDismiss]);

  return (
    <div className={cx(styles.toast, styles[toast.tone])}>
      <Icon name={ICONS[toast.tone]} size={22} />
      <div className={styles.text}>
        <p className={styles.title}>{toast.title}</p>
        {toast.description && <p className={styles.description}>{toast.description}</p>}
      </div>
      <IconButton
        icon="close"
        label={pl.ui.dismiss}
        size="sm"
        onClick={() => onDismiss(toast.id)}
      />
    </div>
  );
}
