/**
 * Maszyna stanów awizacji – czysta funkcja, bez bazy i HTTP.
 *
 *   PENDING_VERIFICATION ─approve→ CONFIRMED ─check-in→ CHECKED_IN ─check-out→ COMPLETED
 *           │                         │  └─(brak przyjazdu)→ NO_SHOW
 *           └─reject→ REJECTED        └─cancel→ CANCELLED   (PENDING też → CANCELLED)
 */
import {
  AppointmentAction,
  AppointmentStatus,
  type AppointmentStatus as Status,
} from '@yardslot/shared';
import { localDateOf } from '../../availability/domain/local-time.js';

const MINUTE = 60_000;

export const Transition = {
  APPROVE: 'APPROVE',
  REJECT: 'REJECT',
  CANCEL: 'CANCEL',
  CHECK_IN: 'CHECK_IN',
  CHECK_OUT: 'CHECK_OUT',
  MARK_NO_SHOW: 'MARK_NO_SHOW',
} as const;
export type Transition = (typeof Transition)[keyof typeof Transition];

interface TransitionDefinition {
  from: readonly Status[];
  to: Status;
  action: AppointmentAction;
}

export const TRANSITIONS: Record<Transition, TransitionDefinition> = {
  APPROVE: {
    from: [AppointmentStatus.PENDING_VERIFICATION],
    to: AppointmentStatus.CONFIRMED,
    action: AppointmentAction.APPROVED,
  },
  REJECT: {
    from: [AppointmentStatus.PENDING_VERIFICATION],
    to: AppointmentStatus.REJECTED,
    action: AppointmentAction.REJECTED,
  },
  CANCEL: {
    from: [AppointmentStatus.PENDING_VERIFICATION, AppointmentStatus.CONFIRMED],
    to: AppointmentStatus.CANCELLED,
    action: AppointmentAction.CANCELLED,
  },
  CHECK_IN: {
    from: [AppointmentStatus.CONFIRMED],
    to: AppointmentStatus.CHECKED_IN,
    action: AppointmentAction.CHECKED_IN,
  },
  CHECK_OUT: {
    from: [AppointmentStatus.CHECKED_IN],
    to: AppointmentStatus.COMPLETED,
    action: AppointmentAction.CHECKED_OUT,
  },
  MARK_NO_SHOW: {
    from: [AppointmentStatus.CONFIRMED],
    to: AppointmentStatus.NO_SHOW,
    action: AppointmentAction.MARKED_NO_SHOW,
  },
};

/** Kto wykonuje akcję: personel, przewoźnik z kontem, system (cron). */
export type ActorKind = 'STAFF' | 'CARRIER' | 'SYSTEM';

export interface TransitionInput {
  appointment: { status: Status; startAt: Date };
  rules: {
    timezone: string;
    lateToleranceMinutes: number;
    noShowAfterMinutes: number;
    cancellationCutoffHours: number;
  };
  actor: ActorKind;
  reason?: string | undefined;
  now: Date;
}

export type TransitionError =
  | 'INVALID_STATUS'
  | 'REASON_REQUIRED'
  | 'CANCELLATION_CUTOFF_PASSED'
  | 'CHECK_IN_WRONG_DAY'
  | 'NO_SHOW_TOO_EARLY';

export type TransitionResult =
  | {
      ok: true;
      from: Status;
      to: Status;
      action: AppointmentAction;
      /** Dodatkowe pola do zapisu (znaczniki czasu, flaga spóźnienia). */
      patch: {
        checkedInAt?: Date;
        arrivedLate?: boolean;
        completedAt?: Date;
        cancelledAt?: Date;
      };
    }
  | { ok: false; error: TransitionError };

/** Sprawdza, czy przejście jest dozwolone, i wylicza skutki. */
export function planTransition(transition: Transition, input: TransitionInput): TransitionResult {
  const def = TRANSITIONS[transition];
  const { appointment, rules, actor, now } = input;
  const reason = input.reason?.trim();

  if (!def.from.includes(appointment.status)) return { ok: false, error: 'INVALID_STATUS' };

  const base = { ok: true as const, from: appointment.status, to: def.to, action: def.action };

  switch (transition) {
    case 'REJECT':
      // Odrzucenie zawsze przez personel – z powodem (trafia do przewoźnika).
      return reason ? { ...base, patch: {} } : { ok: false, error: 'REASON_REQUIRED' };

    case 'CANCEL': {
      if (actor === 'STAFF' && !reason) return { ok: false, error: 'REASON_REQUIRED' };
      if (actor === 'CARRIER') {
        const cutoff = appointment.startAt.getTime() - rules.cancellationCutoffHours * 60 * MINUTE;
        if (now.getTime() > cutoff) return { ok: false, error: 'CANCELLATION_CUTOFF_PASSED' };
      }
      return { ...base, patch: { cancelledAt: now } };
    }

    case 'CHECK_IN': {
      // Wjazd tylko w dniu awizacji (w strefie placu); spóźnienie po tolerancji = flaga.
      if (localDateOf(now, rules.timezone) !== localDateOf(appointment.startAt, rules.timezone)) {
        return { ok: false, error: 'CHECK_IN_WRONG_DAY' };
      }
      const lateAfter = appointment.startAt.getTime() + rules.lateToleranceMinutes * MINUTE;
      return { ...base, patch: { checkedInAt: now, arrivedLate: now.getTime() > lateAfter } };
    }

    case 'CHECK_OUT':
      return { ...base, patch: { completedAt: now } };

    case 'MARK_NO_SHOW': {
      // Ręcznie (brama/dyspozytor) – po upływie tolerancji spóźnienia; automat (cron) – po noShowAfter.
      const minutes = actor === 'SYSTEM' ? rules.noShowAfterMinutes : rules.lateToleranceMinutes;
      if (now.getTime() < appointment.startAt.getTime() + minutes * MINUTE) {
        return { ok: false, error: 'NO_SHOW_TOO_EARLY' };
      }
      return { ...base, patch: {} };
    }

    case 'APPROVE':
      return { ...base, patch: {} };
  }
}

/** Statusy, w których awizację można jeszcze edytować i przekładać. */
export const EDITABLE_STATUSES: readonly Status[] = [
  AppointmentStatus.PENDING_VERIFICATION,
  AppointmentStatus.CONFIRMED,
];

/**
 * Status po przełożeniu terminu: personel i przewoźnik zachowują status (decyzja z E1). Gdy plac
 * wymaga zatwierdzenia dyspozytora (ADR 0015), przewoźnik przekładający potwierdzoną awizację
 * wraca do weryfikacji – nowy termin też musi zatwierdzić dyspozytor.
 */
export function statusAfterReschedule(
  current: Status,
  actor: ActorKind,
  requireDispatcherApproval: boolean,
): Status {
  if (requireDispatcherApproval && actor === 'CARRIER' && current === AppointmentStatus.CONFIRMED) {
    return AppointmentStatus.PENDING_VERIFICATION;
  }
  return current;
}
