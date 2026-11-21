import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Modal } from '../../components/ui/Dialog';
import { Alert } from '../../components/ui/Feedback';
import { Button } from '../../components/ui/Button';
import { pl } from '../../i18n/pl';
import styles from './GatePage.module.scss';

/** Kod wjazdu: 8 znaków z alfabetu bez mylących się znaków (jak w API). */
export const CHECK_IN_CODE = /^[2-9A-HJKMNP-Z]{8}$/;

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

/**
 * Natywny `BarcodeDetector` (Chrome/Android), a gdy go nie ma (Safari, Firefox) – jsQR
 * ładowany dopiero przy pierwszym skanowaniu (osobny fragment paczki).
 */
async function createDetector(): Promise<(canvas: HTMLCanvasElement) => Promise<string | null>> {
  const Native = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => Detector })
    .BarcodeDetector;
  if (Native) {
    const detector = new Native({ formats: ['qr_code'] });
    return async (canvas) => (await detector.detect(canvas))[0]?.rawValue ?? null;
  }
  const { default: jsQR } = await import('jsqr');
  return (canvas) => {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return Promise.resolve(null);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return Promise.resolve(jsQR(image.data, image.width, image.height)?.data ?? null);
  };
}

/** Skaner QR kamerą (tylna kamera telefonu). QR zawiera wyłącznie kod wjazdu. */
export function QrScanner({
  open,
  onClose,
  onDetected,
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  // Najnowszy callback bez restartu kamery przy każdym renderze rodzica.
  const detected = useEffectEvent((code: string) => onDetected(code));

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;
    const canvas = document.createElement('canvas');

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(pl.gate.cameraUnsupported);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
      } catch {
        setError(pl.gate.cameraDenied);
        return;
      }
      const video = videoRef.current;
      if (!video || stopped) return;
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      const detect = await createDetector();

      const tick = async () => {
        if (stopped) return;
        if (video.readyState >= 2 && video.videoWidth > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          canvas.getContext('2d')?.drawImage(video, 0, 0);
          const value = (await detect(canvas).catch(() => null))?.trim().toUpperCase();
          if (value && CHECK_IN_CODE.test(value)) {
            detected(value);
            return;
          }
        }
        frame = requestAnimationFrame(() => void tick());
      };
      void tick();
    };
    void start();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      setError(null);
    };
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={pl.gate.scanTitle}
      description={pl.gate.scanHint}
      footer={<Button onClick={onClose}>{pl.gate.closeScanner}</Button>}
    >
      {error ? (
        <Alert tone="warning" role="alert" title={error} />
      ) : (
        <div className={styles.scanner}>
          <video ref={videoRef} className={styles.video} muted playsInline aria-hidden="true" />
          <span className={styles.scanFrame} aria-hidden="true" />
        </div>
      )}
    </Modal>
  );
}
