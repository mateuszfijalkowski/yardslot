import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type AdminUserListQuery,
  adminUserListResponseSchema,
  adminUserResponseSchema,
  type AppointmentListQuery,
  type AuditLogQuery,
  auditLogListResponseSchema,
  type CarrierAppointmentRequest,
  carrierCompanyResponseSchema,
  type CarrierUpdateAppointmentRequest,
  type CreateCarrierCompanyRequest,
  driverResponseSchema,
  truckResponseSchema,
  type UpdateCarrierCompanyRequest,
  appointmentCalendarResponseSchema,
  appointmentEventResponseSchema,
  appointmentListResponseSchema,
  appointmentNoteResponseSchema,
  appointmentResponseSchema,
  authSessionResponseSchema,
  availabilityResponseSchema,
  carrierListResponseSchema,
  type ChangePasswordRequest,
  type ClosureRequest,
  closureResponseSchema,
  createAppointmentResponseSchema,
  type CreateGuestAppointmentRequest,
  type CreateUserRequest,
  type CurrentUser,
  currentUserSchema,
  type GuestUpdateAppointmentRequest,
  type LoginRequest,
  manageAppointmentResponseSchema,
  publicYardResponseSchema,
  slotsResponseSchema,
  temporaryPasswordResponseSchema,
  type UpdateAppointmentRequest,
  type UpdateOperatingHoursRequest,
  type UpdateUserRequest,
  type UpdateYardRequest,
  yardImpactResponseSchema,
  yardResponseSchema,
} from '@yardslot/shared';
import { z } from 'zod';
import { api, ApiError, readCookie } from './client';

/** Klucze zapytań – prefiksy pozwalają unieważniać całe grupy (np. wszystko o awizacjach). */
export const keys = {
  me: ['auth', 'me'] as const,
  publicYard: ['public', 'yard'] as const,
  availability: (from: string, to: string, vehicleCount: number) =>
    ['public', 'availability', from, to, vehicleCount] as const,
  slots: (date: string, vehicleCount: number) => ['public', 'slots', date, vehicleCount] as const,
  appointments: ['appointments'] as const,
  appointmentList: (query: Partial<AppointmentListQuery>) =>
    ['appointments', 'list', query] as const,
  appointmentCalendar: (from: string, to: string, includeInactive: boolean) =>
    ['appointments', 'calendar', from, to, includeInactive] as const,
  appointment: (id: string) => ['appointments', 'detail', id] as const,
  notes: (id: string) => ['appointments', 'notes', id] as const,
  history: (id: string) => ['appointments', 'history', id] as const,
  carriers: ['carriers'] as const,
};

// ───────────────────────────── Uwierzytelnianie ─────────────────────────────

/** Zalogowany użytkownik albo `null` (gość). */
export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      // Gość (brak ciasteczka sesji) – bez zapytania do API.
      if (!readCookie('ys_csrf')) return null;
      try {
        return await api('/auth/me', { schema: currentUserSchema, retryOn401: true });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LoginRequest) =>
      api('/auth/login', { method: 'POST', body, schema: authSessionResponseSchema }),
    onSuccess: (session) => {
      qc.setQueryData(keys.me, session.user);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      qc.clear();
      qc.setQueryData(keys.me, null);
    },
  });
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ChangePasswordRequest) =>
      api<void>('/auth/change-password', { method: 'POST', body }),
    onSuccess: () => {
      qc.setQueryData<CurrentUser | null>(keys.me, (user) =>
        user ? { ...user, mustChangePassword: false } : user,
      );
    },
  });
}

// ───────────────────────────── Publiczne ─────────────────────────────

export function usePublicYard() {
  return useQuery({
    queryKey: keys.publicYard,
    queryFn: () => api('/public/yard', { schema: publicYardResponseSchema }),
    staleTime: 10 * 60_000,
  });
}

export function useAvailability(from: string, to: string, vehicleCount: number, enabled = true) {
  return useQuery({
    queryKey: keys.availability(from, to, vehicleCount),
    queryFn: () =>
      api('/public/availability', {
        query: { from, to, vehicleCount },
        schema: availabilityResponseSchema,
      }),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

const slotsQuery = (date: string, vehicleCount: number) => ({
  queryKey: keys.slots(date, vehicleCount),
  queryFn: () =>
    api('/public/availability/slots', {
      query: { date, vehicleCount },
      schema: slotsResponseSchema,
    }),
  staleTime: 30_000,
});

/**
 * Wolne godziny dnia. `refetchInterval` – podgląd „na żywo”, dopóki nie ma SSE (E4):
 * formularz zauważy, że wybrany termin właśnie zajęto.
 */
export function useSlots(
  date: string | null,
  vehicleCount: number,
  options: { refetchInterval?: number } = {},
) {
  return useQuery({
    ...slotsQuery(date ?? '', vehicleCount),
    enabled: date !== null,
    ...(options.refetchInterval && { refetchInterval: options.refetchInterval }),
  });
}

/** Wolne godziny kilku dni naraz (widok tygodnia). */
export function useSlotsForDays(dates: readonly string[], vehicleCount: number) {
  return useQueries({ queries: dates.map((date) => slotsQuery(date, vehicleCount)) });
}

export function useCreateGuestAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateGuestAppointmentRequest) =>
      api('/public/appointments', {
        method: 'POST',
        body,
        schema: createAppointmentResponseSchema,
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['public'] }),
  });
}

// ───────────────────────────── Personel ─────────────────────────────

export function useAppointmentList(query: Partial<AppointmentListQuery>) {
  return useQuery({
    queryKey: keys.appointmentList(query),
    queryFn: () =>
      api('/appointments', {
        query,
        schema: appointmentListResponseSchema,
      }),
    placeholderData: keepPreviousData,
  });
}

export function useAppointmentCalendar(from: string, to: string, includeInactive: boolean) {
  return useQuery({
    queryKey: keys.appointmentCalendar(from, to, includeInactive),
    queryFn: () =>
      api('/appointments/calendar', {
        query: { from, to, includeInactive },
        schema: appointmentCalendarResponseSchema,
      }),
    placeholderData: keepPreviousData,
    enabled: from !== '' && to !== '',
  });
}

export function useAppointment(id: string | null) {
  return useQuery({
    queryKey: keys.appointment(id ?? ''),
    queryFn: () => api(`/appointments/${id}`, { schema: appointmentResponseSchema }),
    enabled: id !== null,
  });
}

export function useAppointmentNotes(id: string | null) {
  return useQuery({
    queryKey: keys.notes(id ?? ''),
    queryFn: () =>
      api(`/appointments/${id}/notes`, { schema: z.array(appointmentNoteResponseSchema) }),
    enabled: id !== null,
  });
}

export function useAppointmentHistory(id: string | null) {
  return useQuery({
    queryKey: keys.history(id ?? ''),
    queryFn: () =>
      api(`/appointments/${id}/history`, { schema: z.array(appointmentEventResponseSchema) }),
    enabled: id !== null,
  });
}

export function useCarriers() {
  return useQuery({
    queryKey: keys.carriers,
    queryFn: () => api('/carriers', { schema: carrierListResponseSchema }),
    staleTime: 10 * 60_000,
  });
}

export type StatusAction = 'approve' | 'reject' | 'cancel' | 'check-in' | 'check-out' | 'no-show';

/** Akcje zmiany statusu – po sukcesie odświeżamy wszystko, co dotyczy awizacji i dostępności. */
export function useAppointmentAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: StatusAction; reason?: string }) =>
      api(`/appointments/${id}/${action}`, {
        method: 'POST',
        ...(action === 'approve' || action === 'check-in' || action === 'check-out'
          ? {}
          : { body: reason === undefined ? {} : { reason } }),
        schema: appointmentResponseSchema,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.appointments });
      await qc.invalidateQueries({ queryKey: ['public'] });
    },
  });
}

export function useUpdateAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateAppointmentRequest }) =>
      api(`/appointments/${id}`, { method: 'PATCH', body, schema: appointmentResponseSchema }),
    onSettled: async () => {
      await qc.invalidateQueries({ queryKey: keys.appointments });
      await qc.invalidateQueries({ queryKey: ['public'] });
    },
  });
}

export function useAddNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      api(`/appointments/${id}/notes`, {
        method: 'POST',
        body: { body },
        schema: appointmentNoteResponseSchema,
      }),
    onSuccess: (_note, { id }) => qc.invalidateQueries({ queryKey: keys.notes(id) }),
  });
}

// ───────────────────────────── Link zarządzania (gość) ─────────────────────────────

const manageKey = (token: string) => ['public', 'manage', token] as const;

export function useManageAppointment(token: string) {
  return useQuery({
    queryKey: manageKey(token),
    queryFn: () =>
      api(`/public/appointments/manage/${token}`, { schema: manageAppointmentResponseSchema }),
    retry: false,
  });
}

export function useUpdateManagedAppointment(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: GuestUpdateAppointmentRequest) =>
      api(`/public/appointments/manage/${token}`, {
        method: 'PATCH',
        body,
        schema: manageAppointmentResponseSchema,
      }),
    onSuccess: (data) => qc.setQueryData(manageKey(token), data),
    onSettled: () => qc.invalidateQueries({ queryKey: ['public', 'slots'] }),
  });
}

export function useCancelManagedAppointment(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api(`/public/appointments/manage/${token}`, {
        method: 'DELETE',
        schema: manageAppointmentResponseSchema,
      }),
    onSuccess: (data) => qc.setQueryData(manageKey(token), data),
  });
}

/** Adres pliku .ics (pobierany bezpośrednio przez przeglądarkę). */
export const manageIcsUrl = (token: string) => `/api/v1/public/appointments/manage/${token}/ics`;

// ───────────────────────────── Administracja ─────────────────────────────

export function useAdminUsers(query: Partial<AdminUserListQuery>) {
  return useQuery({
    queryKey: ['admin', 'users', query],
    queryFn: () => api('/admin/users', { query, schema: adminUserListResponseSchema }),
    placeholderData: keepPreviousData,
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateUserRequest) =>
      api('/admin/users', { method: 'POST', body, schema: temporaryPasswordResponseSchema }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateUserRequest }) =>
      api(`/admin/users/${id}`, { method: 'PATCH', body, schema: adminUserResponseSchema }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
}

export function useResetUserPassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/admin/users/${id}/reset-password`, {
        method: 'POST',
        schema: temporaryPasswordResponseSchema,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
}

export function useUnlockUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/admin/users/${id}/unlock`, { method: 'POST', schema: adminUserResponseSchema }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
}

/** Plac do konfiguracji (UI obsługuje na start jeden plac – pierwszy z listy). */
export function useAdminYard() {
  return useQuery({
    queryKey: ['admin', 'yard'],
    queryFn: async () => {
      const yards = await api('/yards', { schema: z.array(yardResponseSchema) });
      if (!yards[0]) throw new Error('Brak placu w bazie.');
      return yards[0];
    },
  });
}

function useYardMutation<TBody>(path: (yardId: string) => string, method: 'PATCH' | 'PUT') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ yardId, body }: { yardId: string; body: TBody }) =>
      api(path(yardId), { method, body, schema: yardResponseSchema }),
    onSuccess: async (yard) => {
      qc.setQueryData(['admin', 'yard'], yard);
      await qc.invalidateQueries({ queryKey: ['public'] });
    },
  });
}

export const useUpdateYard = () =>
  useYardMutation<UpdateYardRequest>((id) => `/admin/yards/${id}`, 'PATCH');
export const useUpdateOperatingHours = () =>
  useYardMutation<UpdateOperatingHoursRequest>((id) => `/admin/yards/${id}/operating-hours`, 'PUT');

export function useClosures(yardId: string | undefined, from: string) {
  return useQuery({
    queryKey: ['admin', 'closures', yardId, from],
    queryFn: () =>
      api(`/yards/${yardId}/closures`, { query: { from }, schema: z.array(closureResponseSchema) }),
    enabled: yardId !== undefined,
  });
}

export function useCreateClosure() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ yardId, body }: { yardId: string; body: ClosureRequest }) =>
      api(`/admin/yards/${yardId}/closures`, {
        method: 'POST',
        body,
        schema: closureResponseSchema,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'closures'] });
      await qc.invalidateQueries({ queryKey: ['public'] });
    },
  });
}

export function useDeleteClosure() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ yardId, id }: { yardId: string; id: string }) =>
      api<void>(`/admin/yards/${yardId}/closures/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'closures'] });
      await qc.invalidateQueries({ queryKey: ['public'] });
    },
  });
}

/** Podgląd wpływu blokady (aktywne awizacje w przedziale). */
export function useYardImpact(yardId: string | undefined, from: string | null, to: string | null) {
  return useQuery({
    queryKey: ['admin', 'impact', yardId, from, to],
    queryFn: () =>
      api(`/admin/yards/${yardId}/impact`, {
        query: { from: from!, to: to! },
        schema: yardImpactResponseSchema,
      }),
    enabled: yardId !== undefined && from !== null && to !== null && from < to,
  });
}

/** Konfiguracja placu dla personelu (tolerancja spóźnienia, no-show) – ten sam odczyt co w panelu admina. */
export const useStaffYard = useAdminYard;

/** Brama: wjazd po kodzie z QR lub wpisanym ręcznie. */
export function useGateCheckIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) =>
      api('/gate/check-in', { method: 'POST', body: { code }, schema: appointmentResponseSchema }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.appointments }),
  });
}

// ───────────────────────────── Przewoźnik (konto) ─────────────────────────────

export function useCarrierCompany(enabled = true) {
  return useQuery({
    queryKey: ['carrier', 'company'],
    queryFn: () => api('/carrier/company', { schema: carrierCompanyResponseSchema }),
    enabled,
    staleTime: 60_000,
  });
}

export function useCarrierAppointments(query: Partial<AppointmentListQuery>) {
  return useQuery({
    queryKey: ['appointments', 'carrier', query],
    queryFn: () => api('/carrier/appointments', { query, schema: appointmentListResponseSchema }),
    placeholderData: keepPreviousData,
  });
}

export function useCarrierAppointment(id: string | null) {
  return useQuery({
    queryKey: ['appointments', 'carrier', 'detail', id],
    queryFn: () => api(`/carrier/appointments/${id}`, { schema: appointmentResponseSchema }),
    enabled: id !== null,
  });
}

function useCarrierAppointmentMutation<TVars>(
  fn: (vars: TVars) => Promise<z.infer<typeof appointmentResponseSchema>>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: async () => {
      await qc.invalidateQueries({ queryKey: keys.appointments });
      await qc.invalidateQueries({ queryKey: ['public'] });
    },
  });
}

export const useCreateCarrierAppointment = () =>
  useCarrierAppointmentMutation((body: CarrierAppointmentRequest) =>
    api('/carrier/appointments', { method: 'POST', body, schema: appointmentResponseSchema }),
  );

export const useUpdateCarrierAppointment = () =>
  useCarrierAppointmentMutation(
    ({ id, body }: { id: string; body: CarrierUpdateAppointmentRequest }) =>
      api(`/carrier/appointments/${id}`, {
        method: 'PATCH',
        body,
        schema: appointmentResponseSchema,
      }),
  );

export const useCancelCarrierAppointment = () =>
  useCarrierAppointmentMutation(({ id, reason }: { id: string; reason?: string }) =>
    api(`/carrier/appointments/${id}/cancel`, {
      method: 'POST',
      body: reason ? { reason } : {},
      schema: appointmentResponseSchema,
    }),
  );

export function useCarrierDrivers(enabled = true) {
  return useQuery({
    queryKey: ['carrier', 'drivers'],
    queryFn: () => api('/carrier/drivers', { schema: z.array(driverResponseSchema) }),
    enabled,
  });
}

export function useCarrierTrucks(enabled = true) {
  return useQuery({
    queryKey: ['carrier', 'trucks'],
    queryFn: () => api('/carrier/trucks', { schema: z.array(truckResponseSchema) }),
    enabled,
  });
}

/** Zapis/usuwanie kierowcy lub lawety (`kind`) – po sukcesie odświeżenie listy. */
export function useSaveFleetItem<TBody>(kind: 'drivers' | 'trucks') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: TBody }) =>
      api(`/carrier/${kind}${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['carrier', kind] }),
  });
}

export function useDeleteFleetItem(kind: 'drivers' | 'trucks') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/carrier/${kind}/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['carrier', kind] }),
  });
}

// ───────────────────────────── Admin: przewoźnicy, audyt ─────────────────────────────

export function useAdminCarriers() {
  return useQuery({
    queryKey: ['admin', 'carriers'],
    queryFn: () => api('/admin/carriers', { schema: z.array(carrierCompanyResponseSchema) }),
  });
}

export function useSaveCarrierCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id?: string;
      body: CreateCarrierCompanyRequest | UpdateCarrierCompanyRequest;
    }) =>
      api(id ? `/admin/carriers/${id}` : '/admin/carriers', {
        method: id ? 'PATCH' : 'POST',
        body,
        schema: carrierCompanyResponseSchema,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'carriers'] });
      await qc.invalidateQueries({ queryKey: keys.carriers });
    },
  });
}

export function useAuditLog(query: Partial<AuditLogQuery>) {
  return useQuery({
    queryKey: ['admin', 'audit', query],
    queryFn: () => api('/admin/audit-log', { query, schema: auditLogListResponseSchema }),
    placeholderData: keepPreviousData,
  });
}

export function useAuditActions() {
  return useQuery({
    queryKey: ['admin', 'audit', 'actions'],
    queryFn: () => api('/admin/audit-log/actions', { schema: z.array(z.string()) }),
    staleTime: 60_000,
  });
}

/** Laweta nie zabrała auta (backlog B1) – usunięcie z awizacji. */
export function useRemoveVehicle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: { vin?: string; reason: string } }) =>
      api(`/appointments/${id}/remove-vehicle`, {
        method: 'POST',
        body,
        schema: appointmentResponseSchema,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.appointments });
      await qc.invalidateQueries({ queryKey: ['public'] });
    },
  });
}
