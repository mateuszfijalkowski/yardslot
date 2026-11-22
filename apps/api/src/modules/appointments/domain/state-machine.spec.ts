import { AppointmentStatus } from '@yardslot/shared';
import {
  type ActorKind,
  planTransition,
  statusAfterReschedule,
  Transition,
  type TransitionInput,
  TRANSITIONS,
} from './state-machine.js';

const START = new Date('2026-12-02T09:00:00Z'); // 10:00 w Warszawie
const rules = {
  timezone: 'Europe/Warsaw',
  lateToleranceMinutes: 30,
  noShowAfterMinutes: 60,
  cancellationCutoffHours: 2,
};

function input(
  status: AppointmentStatus,
  overrides: Partial<Omit<TransitionInput, 'appointment' | 'rules'>> = {},
): TransitionInput {
  return {
    appointment: { status, startAt: START },
    rules,
    actor: 'STAFF',
    now: new Date('2026-12-02T08:00:00Z'),
    ...overrides,
  };
}

const minutesAfterStart = (m: number) => new Date(START.getTime() + m * 60_000);

describe('planTransition – tabela przejść', () => {
  const allStatuses = Object.values(AppointmentStatus);

  it.each(Object.entries(TRANSITIONS))(
    '%s jest dozwolone tylko ze statusów źródłowych',
    (transition, def) => {
      for (const status of allStatuses) {
        const result = planTransition(transition as Transition, {
          ...input(status, { reason: 'powód', now: minutesAfterStart(90) }),
          // Wjazd/no-show sprawdzamy w dniu awizacji, po tolerancji.
        });
        const allowed = def.from.includes(status);
        if (allowed) expect(result).toMatchObject({ ok: true, from: status, to: def.to });
        else expect(result).toEqual({ ok: false, error: 'INVALID_STATUS' });
      }
    },
  );

  it('stany końcowe nie mają wyjścia', () => {
    for (const status of ['COMPLETED', 'REJECTED', 'CANCELLED', 'NO_SHOW'] as const) {
      for (const transition of Object.values(Transition)) {
        expect(planTransition(transition, input(status, { reason: 'x' })).ok).toBe(false);
      }
    }
  });
});

describe('planTransition – reguły biznesowe', () => {
  it('odrzucenie wymaga powodu (pusty / same spacje = brak)', () => {
    expect(planTransition('REJECT', input('PENDING_VERIFICATION'))).toEqual({
      ok: false,
      error: 'REASON_REQUIRED',
    });
    expect(planTransition('REJECT', input('PENDING_VERIFICATION', { reason: '   ' })).ok).toBe(
      false,
    );
    expect(
      planTransition('REJECT', input('PENDING_VERIFICATION', { reason: 'Brak dokumentu' })).ok,
    ).toBe(true);
  });

  it('anulowanie przez personel wymaga powodu; przewoźnik – bez powodu, ale do terminu granicznego', () => {
    expect(planTransition('CANCEL', input('CONFIRMED')).ok).toBe(false);
    expect(planTransition('CANCEL', input('CONFIRMED', { reason: 'Zmiana planu' }))).toMatchObject({
      ok: true,
      patch: { cancelledAt: new Date('2026-12-02T08:00:00Z') },
    });

    for (const actor of ['CARRIER'] as ActorKind[]) {
      // Start 09:00Z, granica 2 h → 07:00Z.
      expect(
        planTransition(
          'CANCEL',
          input('CONFIRMED', { actor, now: new Date('2026-12-02T07:00:00Z') }),
        ).ok,
      ).toBe(true);
      expect(
        planTransition(
          'CANCEL',
          input('CONFIRMED', { actor, now: new Date('2026-12-02T07:00:01Z') }),
        ),
      ).toEqual({
        ok: false,
        error: 'CANCELLATION_CUTOFF_PASSED',
      });
    }
    // Personel może anulować także po terminie granicznym.
    expect(
      planTransition('CANCEL', input('CONFIRMED', { reason: 'x', now: minutesAfterStart(-5) })).ok,
    ).toBe(true);
  });

  it('wjazd: flaga spóźnienia dopiero po tolerancji', () => {
    expect(
      planTransition('CHECK_IN', input('CONFIRMED', { now: minutesAfterStart(30) })),
    ).toMatchObject({
      ok: true,
      patch: { arrivedLate: false, checkedInAt: minutesAfterStart(30) },
    });
    expect(
      planTransition('CHECK_IN', input('CONFIRMED', { now: minutesAfterStart(31) })),
    ).toMatchObject({
      ok: true,
      patch: { arrivedLate: true },
    });
    // Wcześniejszy przyjazd tego samego dnia jest w porządku.
    expect(
      planTransition('CHECK_IN', input('CONFIRMED', { now: minutesAfterStart(-120) })).ok,
    ).toBe(true);
  });

  it('wjazd tylko w dniu awizacji (strefa placu, nie UTC)', () => {
    // 2026-12-01T23:30Z = 2.12 00:30 w Warszawie → ten sam dzień lokalny.
    expect(
      planTransition('CHECK_IN', input('CONFIRMED', { now: new Date('2026-12-01T23:30:00Z') })).ok,
    ).toBe(true);
    expect(
      planTransition('CHECK_IN', input('CONFIRMED', { now: new Date('2026-12-01T22:30:00Z') })),
    ).toEqual({
      ok: false,
      error: 'CHECK_IN_WRONG_DAY',
    });
  });

  it('wyjazd zapisuje czas zakończenia', () => {
    expect(
      planTransition('CHECK_OUT', input('CHECKED_IN', { now: minutesAfterStart(50) })),
    ).toMatchObject({
      ok: true,
      to: 'COMPLETED',
      patch: { completedAt: minutesAfterStart(50) },
    });
  });

  it('no-show: ręcznie po tolerancji spóźnienia, automatycznie po noShowAfter', () => {
    expect(
      planTransition('MARK_NO_SHOW', input('CONFIRMED', { now: minutesAfterStart(29) })),
    ).toEqual({
      ok: false,
      error: 'NO_SHOW_TOO_EARLY',
    });
    expect(
      planTransition('MARK_NO_SHOW', input('CONFIRMED', { now: minutesAfterStart(30) })).ok,
    ).toBe(true);
    expect(
      planTransition(
        'MARK_NO_SHOW',
        input('CONFIRMED', { actor: 'SYSTEM', now: minutesAfterStart(59) }),
      ).ok,
    ).toBe(false);
    expect(
      planTransition(
        'MARK_NO_SHOW',
        input('CONFIRMED', { actor: 'SYSTEM', now: minutesAfterStart(60) }),
      ).ok,
    ).toBe(true);
  });
});

describe('statusAfterReschedule', () => {
  it('bez wymogu zatwierdzenia: przewoźnik i personel zachowują status', () => {
    expect(statusAfterReschedule('CONFIRMED', 'CARRIER', false)).toBe('CONFIRMED');
    expect(statusAfterReschedule('CONFIRMED', 'STAFF', false)).toBe('CONFIRMED');
    expect(statusAfterReschedule('PENDING_VERIFICATION', 'CARRIER', false)).toBe(
      'PENDING_VERIFICATION',
    );
  });

  it('plac wymaga zatwierdzenia: przełożenie przez przewoźnika wraca do weryfikacji', () => {
    expect(statusAfterReschedule('CONFIRMED', 'CARRIER', true)).toBe('PENDING_VERIFICATION');
    expect(statusAfterReschedule('PENDING_VERIFICATION', 'CARRIER', true)).toBe(
      'PENDING_VERIFICATION',
    );
  });

  it('personel przekłada bez ponownej weryfikacji także przy wymogu zatwierdzenia', () => {
    expect(statusAfterReschedule('CONFIRMED', 'STAFF', true)).toBe('CONFIRMED');
  });
});
