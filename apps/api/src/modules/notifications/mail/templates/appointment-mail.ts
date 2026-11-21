import type { AppointmentStatus, AppointmentType } from '@yardslot/shared';
import { formatLocal, plural } from '../../../../common/format/pl-format.js';
import type { AppointmentMailTemplate } from '../mail-queue.js';
import { type MailContent, type MailTone, renderMail, type RenderedMail } from './layout.js';

export interface AppointmentMailContext {
  template: AppointmentMailTemplate;
  appointment: {
    referenceNumber: string;
    type: AppointmentType;
    status: AppointmentStatus;
    startAt: Date;
    endAt: Date;
    vehicleCount: number;
    documentNumber: string;
    truckPlate: string;
    trailerPlate: string | null;
    vins: readonly string[];
    checkInCode: string;
    contactName: string;
  };
  yard: { name: string; address: string; timezone: string };
  /** Link zarządzania (gość) albo do panelu (przewoźnik z kontem). */
  link?: { kind: 'manage' | 'panel'; url: string; expiresAt?: Date } | null;
  reason?: string | null;
  previousStartAt?: Date | null;
  /** cid osadzonego kodu QR (gdy mail go zawiera). */
  qrCid?: string;
}

const TYPE_LABEL: Record<AppointmentType, string> = { DELIVERY: 'Dostawa', PICKUP: 'Odbiór' };

const STATUS_BADGE: Record<AppointmentStatus, { label: string; tone: MailTone }> = {
  PENDING_VERIFICATION: { label: 'Do weryfikacji', tone: 'warning' },
  CONFIRMED: { label: 'Potwierdzona', tone: 'success' },
  REJECTED: { label: 'Odrzucona', tone: 'danger' },
  CANCELLED: { label: 'Anulowana', tone: 'inactive' },
  CHECKED_IN: { label: 'Na placu', tone: 'info' },
  COMPLETED: { label: 'Zakończona', tone: 'success' },
  NO_SHOW: { label: 'Nie przyjechał', tone: 'danger' },
};

function slot(ctx: AppointmentMailContext): string {
  const { startAt, endAt } = ctx.appointment;
  return `${formatLocal(startAt, ctx.yard.timezone)}–${formatLocal(endAt, ctx.yard.timezone, 'HH:mm')}`;
}

function details(
  ctx: AppointmentMailContext,
  withCode: boolean,
): [label: string, value: string, mono?: boolean][] {
  const a = ctx.appointment;
  const vehicles = `${a.vehicleCount} ${plural(a.vehicleCount, ['auto', 'auta', 'aut'])}`;
  return [
    ['Numer', a.referenceNumber, true],
    ['Termin', slot(ctx)],
    ['Typ', `${TYPE_LABEL[a.type]}, ${vehicles}`],
    ['Laweta', a.trailerPlate ? `${a.truckPlate} / ${a.trailerPlate}` : a.truckPlate, true],
    ['Dokument', a.documentNumber, true],
    ['VIN-y', a.vins.length ? `${a.vins.length} z ${a.vehicleCount}` : 'jeszcze nie podano'],
    ...(withCode ? ([['Kod wjazdu', a.checkInCode, true]] as [string, string, boolean][]) : []),
    ['Plac', `${ctx.yard.name}, ${ctx.yard.address}`],
  ];
}

function linkAction(ctx: AppointmentMailContext): Pick<MailContent, 'action' | 'note'> {
  if (!ctx.link) return {};
  if (ctx.link.kind === 'panel') {
    return { action: { label: 'Otwórz panel przewoźnika', url: ctx.link.url } };
  }
  return {
    action: { label: 'Zarządzaj awizacją', url: ctx.link.url },
    note:
      'Przez link możesz uzupełnić VIN-y i dane kierowcy, przełożyć lub anulować awizację. ' +
      'Nie przekazuj go osobom trzecim' +
      (ctx.link.expiresAt
        ? ` – jest ważny do ${formatLocal(ctx.link.expiresAt, ctx.yard.timezone, 'd MMMM yyyy')}.`
        : '.'),
  };
}

function qrImage(ctx: AppointmentMailContext): MailContent['image'] {
  return ctx.qrCid
    ? {
        cid: ctx.qrCid,
        alt: `Kod QR wjazdu ${ctx.appointment.checkInCode}`,
        caption: `Pokaż kod na bramie lub podaj: ${ctx.appointment.checkInCode}`,
      }
    : undefined;
}

/** Temat + treść (HTML i tekst) maila o awizacji. */
export function renderAppointmentMail(ctx: AppointmentMailContext): RenderedMail {
  const a = ctx.appointment;
  const ref = a.referenceNumber;
  const greeting = `Dzień dobry, ${a.contactName}!`;
  const badge = STATUS_BADGE[a.status];

  switch (ctx.template) {
    case 'RECEIVED':
      return renderMail(`Przyjęliśmy zgłoszenie ${ref}`, {
        preheader: `Awizacja ${ref} czeka na weryfikację przez dyspozytora.`,
        title: 'Zgłoszenie przyjęte',
        badge,
        paragraphs: [
          greeting,
          'Dziękujemy za awizację. Dyspozytor sprawdzi zgłoszenie – potwierdzenie z kodem QR do wjazdu wyślemy osobnym mailem.',
        ],
        details: details(ctx, false),
        ...linkAction(ctx),
      });

    case 'CONFIRMED':
      return renderMail(`Awizacja ${ref} potwierdzona`, {
        preheader: `Termin ${slot(ctx)} potwierdzony. Kod wjazdu: ${a.checkInCode}.`,
        title: 'Awizacja potwierdzona',
        badge,
        paragraphs: [
          greeting,
          'Termin jest potwierdzony. Na bramie pokaż kod QR z tego maila albo podaj kod wjazdu. W załączniku plik .ics – dodasz termin do kalendarza w telefonie.',
        ],
        details: details(ctx, true),
        image: qrImage(ctx),
        ...linkAction(ctx),
      });

    case 'REJECTED':
      return renderMail(`Awizacja ${ref} odrzucona`, {
        preheader: `Dyspozytor odrzucił awizację ${ref}.`,
        title: 'Awizacja odrzucona',
        badge,
        paragraphs: [
          greeting,
          'Niestety nie możemy przyjąć tej awizacji. Możesz zarezerwować inny termin w kalendarzu dostępności.',
        ],
        ...(ctx.reason && {
          callout: { title: 'Powód', body: ctx.reason, tone: 'danger' as const },
        }),
        details: details(ctx, false),
      });

    case 'CANCELLED':
      return renderMail(`Awizacja ${ref} anulowana`, {
        preheader: `Awizacja ${ref} została anulowana.`,
        title: 'Awizacja anulowana',
        badge,
        paragraphs: [
          greeting,
          'Awizacja została anulowana, a termin zwolniony. Załączony plik .ics usunie wydarzenie z kalendarza.',
        ],
        ...(ctx.reason && {
          callout: { title: 'Powód', body: ctx.reason, tone: 'inactive' as const },
        }),
        details: details(ctx, false),
      });

    case 'RESCHEDULED': {
      const pending = a.status === 'PENDING_VERIFICATION';
      return renderMail(`Nowy termin awizacji ${ref}`, {
        preheader: `Nowy termin: ${slot(ctx)}.`,
        title: 'Zmiana terminu',
        badge,
        paragraphs: [
          greeting,
          pending
            ? 'Termin awizacji został zmieniony. Zgłoszenie wraca do weryfikacji – potwierdzenie wyślemy osobnym mailem.'
            : 'Termin awizacji został zmieniony. Kod wjazdu się nie zmienia; w załączniku zaktualizowany plik .ics.',
        ],
        ...(ctx.previousStartAt && {
          callout: {
            title: 'Poprzedni termin',
            body: formatLocal(ctx.previousStartAt, ctx.yard.timezone),
            tone: 'info' as const,
          },
        }),
        details: details(ctx, !pending),
        image: pending ? undefined : qrImage(ctx),
        ...linkAction(ctx),
      });
    }

    case 'REMINDER':
      return renderMail(`Przypomnienie: awizacja ${ref} jutro`, {
        preheader: `Przyjazd ${slot(ctx)}. Kod wjazdu: ${a.checkInCode}.`,
        title: 'Przypomnienie o przyjeździe',
        badge,
        paragraphs: [
          greeting,
          'Przypominamy o jutrzejszym przyjeździe na plac. Jeśli plan się zmienił, przełóż lub anuluj awizację – zwolniony termin przyda się innym przewoźnikom.',
        ],
        details: details(ctx, true),
        image: qrImage(ctx),
        ...linkAction(ctx),
      });
  }
}
