import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pl } from '../../i18n/pl';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/names';
import { IconButton } from './Button';
import { cx } from './cx';
import { ToastContext, type ToastOptions } from './toast-context';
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
 * podwójnego ogłaszania (zagnieżdżone regiony live).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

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

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className={styles.region}
        role="region"
        aria-label={pl.ui.notifications}
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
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
