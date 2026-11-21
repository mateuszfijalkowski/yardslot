import type { AppointmentResponse } from '@yardslot/shared';
import type { AppointmentStatus, UserRole } from '@yardslot/shared';
import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import type { StatusAction } from '../../api/queries';

/** Parametr URL otwierający szufladę szczegółów (`?awizacja=<id>`) – link można komuś wysłać. */
export const DRAWER_PARAM = 'awizacja';

export function useOpenAppointment() {
  const [params, setParams] = useSearchParams();
  const open = useCallback(
    (id: string) => {
      const next = new URLSearchParams(params);
      next.set(DRAWER_PARAM, id);
      setParams(next);
    },
    [params, setParams],
  );
  const close = useCallback(() => {
    const next = new URLSearchParams(params);
    next.delete(DRAWER_PARAM);
    setParams(next);
  }, [params, setParams]);
  return { openId: params.get(DRAWER_PARAM), open, close };
}

export type DrawerAction = StatusAction | 'edit';

const DISPATCH: readonly UserRole[] = ['DISPATCHER', 'ADMIN'];
const GATE: readonly UserRole[] = ['GATE', 'DISPATCHER', 'ADMIN'];

/**
 * Akcje dostępne dla statusu i roli – lustro reguł API (maszyna stanów + RBAC), żeby nie pokazywać
 * przycisków, które i tak zakończyłyby się błędem. Ostateczna kontrola zawsze na serwerze.
 */
export function availableActions(status: AppointmentStatus, role: UserRole): DrawerAction[] {
  const can = (roles: readonly UserRole[]) => roles.includes(role);
  const actions: DrawerAction[] = [];
  if (status === 'PENDING_VERIFICATION') {
    if (can(DISPATCH)) actions.push('approve', 'reject', 'edit', 'cancel');
  } else if (status === 'CONFIRMED') {
    if (can(GATE)) actions.push('check-in');
    if (can(DISPATCH)) actions.push('edit');
    if (can(GATE)) actions.push('no-show');
    if (can(DISPATCH)) actions.push('cancel');
  } else if (status === 'CHECKED_IN') {
    if (can(GATE)) actions.push('check-out');
  }
  return actions;
}

/** Czy można usunąć auto: potwierdzona lub na placu i więcej niż jedno auto (backlog B1). */
export function canRemoveVehicle(a: Pick<AppointmentResponse, 'status' | 'vehicleCount'>) {
  return (a.status === 'CONFIRMED' || a.status === 'CHECKED_IN') && a.vehicleCount > 1;
}
