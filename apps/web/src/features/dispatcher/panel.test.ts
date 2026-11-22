import type { CurrentUser } from '@yardslot/shared';
import { homeFor, navItemsFor } from '../../app/navigation';
import { availableActions } from './panel-state';

const user = (role: CurrentUser['role']): CurrentUser => ({
  id: '00000000-0000-0000-0000-000000000000',
  email: 'x@example.com',
  firstName: 'A',
  lastName: 'B',
  role,
  carrierCompanyId: null,
  mustChangePassword: false,
});

describe('availableActions – lustro maszyny stanów i RBAC', () => {
  it('dyspozytor: weryfikacja zgłoszenia i obsługa potwierdzonej awizacji', () => {
    expect(availableActions('PENDING_VERIFICATION', 'DISPATCHER')).toEqual([
      'approve',
      'reject',
      'edit',
      'cancel',
    ]);
    expect(availableActions('CONFIRMED', 'DISPATCHER')).toEqual([
      'check-in',
      'edit',
      'no-show',
      'cancel',
    ]);
    expect(availableActions('CHECKED_IN', 'DISPATCHER')).toEqual(['check-out']);
  });

  it('ochrona: tylko wjazd, wyjazd i no-show – bez weryfikacji i edycji', () => {
    expect(availableActions('PENDING_VERIFICATION', 'GATE')).toEqual([]);
    expect(availableActions('CONFIRMED', 'GATE')).toEqual(['check-in', 'no-show']);
  });

  it('stany końcowe nie mają akcji; przewoźnik nie ma akcji personelu', () => {
    for (const status of ['COMPLETED', 'REJECTED', 'CANCELLED', 'NO_SHOW'] as const) {
      expect(availableActions(status, 'ADMIN')).toEqual([]);
    }
    expect(availableActions('CONFIRMED', 'CARRIER')).toEqual([]);
  });
});

describe('nawigacja wg roli', () => {
  it('bez logowania – brak menu (aplikacja pokazuje tylko logowanie)', () => {
    expect(navItemsFor(null)).toEqual([]);
  });

  it('przewoźnik: rezerwacja i panel; bez widoków personelu', () => {
    expect(navItemsFor(user('CARRIER')).map((i) => i.to)).toEqual(['/rezerwacja', '/przewoznik']);
  });

  it('dyspozytor ma kolejkę weryfikacji, ochrona nie; admin ma administrację', () => {
    expect(navItemsFor(user('DISPATCHER')).map((i) => i.to)).toEqual([
      '/brama',
      '/panel',
      '/panel/weryfikacja',
      '/panel/awizacje',
      '/panel/statystyki',
    ]);
    expect(navItemsFor(user('GATE')).map((i) => i.to)).toEqual([
      '/brama',
      '/panel',
      '/panel/awizacje',
    ]);
    expect(navItemsFor(user('ADMIN')).map((i) => i.to)).toContain('/admin');
  });

  it('po zalogowaniu: przewoźnik → rezerwacja, ochrona → brama, dyspozytor → panel', () => {
    expect(homeFor(user('CARRIER'))).toBe('/rezerwacja');
    expect(homeFor(user('GATE'))).toBe('/brama');
    expect(homeFor(user('DISPATCHER'))).toBe('/panel');
  });
});
