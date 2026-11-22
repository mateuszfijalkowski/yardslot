import { type ReactNode, useEffect, useId, useRef } from 'react';
import { pl } from '../../i18n/pl';
import { IconButton } from './Button';
import { cx } from './cx';
import styles from './Dialog.module.scss';
import { ToastOutlet } from './ToastProvider';

interface DialogBaseProps {
  open: boolean;
  /** Wywoływane przy każdym zamknięciu: Esc, przycisk „Zamknij”, kliknięcie tła. */
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
}

/**
 * Wspólna implementacja na natywnym `<dialog>` + `showModal()`:
 * - przeglądarka czyni resztę strony nieaktywną (fokus nie ucieka poza okno),
 * - Esc zamyka (zdarzenie `cancel` → `close`),
 * - po zamknięciu fokus wraca do elementu, który okno otworzył,
 * - nazwa i opis okna przez `aria-labelledby` / `aria-describedby`.
 */
function DialogBase({
  open,
  onClose,
  title,
  description,
  footer,
  children,
  className,
}: DialogBaseProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const handleClose = () => {
      onCloseRef.current();
      opener.current?.focus();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, []);

  return (
    <dialog
      ref={ref}
      className={cx(styles.dialog, className)}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      // Kliknięcie w tło (poza panelem) – cel zdarzenia to sam <dialog>.
      onClick={(event) => {
        if (event.target === event.currentTarget) ref.current?.close();
      }}
    >
      {open && (
        <div className={styles.panel}>
          <header className={styles.header}>
            <div className={styles.titles}>
              <h2 id={titleId} className={styles.title}>
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className={styles.description}>
                  {description}
                </p>
              )}
            </div>
            <IconButton icon="close" label={pl.ui.close} onClick={() => ref.current?.close()} />
          </header>
          <div className={styles.body}>{children}</div>
          {footer && <footer className={styles.footer}>{footer}</footer>}
        </div>
      )}
      {open && <ToastOutlet />}
    </dialog>
  );
}

export interface ModalProps extends DialogBaseProps {
  size?: 'sm' | 'md' | 'lg';
}

export function Modal({ size = 'md', className, ...props }: ModalProps) {
  return (
    <DialogBase {...props} className={cx(styles.modal, size !== 'md' && styles[size], className)} />
  );
}

/** Szuflada: z prawej (tablet, desktop) lub od dołu (telefon) – np. szczegóły awizacji. */
export function Drawer({ className, ...props }: DialogBaseProps) {
  return <DialogBase {...props} className={cx(styles.drawer, className)} />;
}
