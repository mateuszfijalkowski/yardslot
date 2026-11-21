import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type AppointmentListQuery,
  appointmentCalendarResponseSchema,
  appointmentEventResponseSchema,
  appointmentListResponseSchema,
  appointmentNoteResponseSchema,
  appointmentResponseSchema,
  authSessionResponseSchema,
  availabilityResponseSchema,
  carrierListResponseSchema,
  type ChangePasswordRequest,
  createAppointmentResponseSchema,
  type CreateGuestAppointmentRequest,
  currentUserSchema,
  type LoginRequest,
  publicYardResponseSchema,
  slotsResponseSchema,
  type UpdateAppointmentRequest,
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
  return useMutation({
    mutationFn: (body: ChangePasswordRequest) =>
      api<void>('/auth/change-password', { method: 'POST', body }),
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
