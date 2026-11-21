import { describe, expect, it } from 'vitest';
import { ACTIVE_APPOINTMENT_STATUSES, AppointmentStatus } from './index.js';

describe('AppointmentStatus', () => {
  it('liczy do pojemności placu tylko statusy aktywne', () => {
    expect(ACTIVE_APPOINTMENT_STATUSES).toEqual([
      AppointmentStatus.PENDING_VERIFICATION,
      AppointmentStatus.CONFIRMED,
      AppointmentStatus.CHECKED_IN,
    ]);
  });

  it('nie traktuje statusów końcowych jako aktywnych', () => {
    const terminal = [
      AppointmentStatus.COMPLETED,
      AppointmentStatus.REJECTED,
      AppointmentStatus.CANCELLED,
      AppointmentStatus.NO_SHOW,
    ];
    for (const status of terminal) {
      expect(ACTIVE_APPOINTMENT_STATUSES).not.toContain(status);
    }
  });
});
