import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

/** Kod QR jako SVG (data URI) – zawiera wyłącznie kod wjazdu, bez danych osobowych. */
export function useQrCode(value: string | null | undefined): string | null {
  const [state, setState] = useState<{ value: string; src: string } | null>(null);
  useEffect(() => {
    if (!value) return;
    let cancelled = false;
    void QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(
      (svg) => {
        if (!cancelled) {
          setState({ value, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [value]);
  // Obraz tylko dla bieżącej wartości (po zmianie kodu stary QR nie jest pokazywany).
  return state && state.value === value ? state.src : null;
}
