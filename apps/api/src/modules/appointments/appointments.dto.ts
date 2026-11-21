import {
  appointmentCalendarQuerySchema,
  appointmentCalendarResponseSchema,
  appointmentEventResponseSchema,
  appointmentListQuerySchema,
  appointmentListResponseSchema,
  appointmentNoteResponseSchema,
  appointmentResponseSchema,
  createAppointmentResponseSchema,
  createGuestAppointmentRequestSchema,
  createNoteRequestSchema,
  optionalReasonRequestSchema,
  reasonRequestSchema,
  updateAppointmentRequestSchema,
  uuidSchema,
} from '@yardslot/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class CreateGuestAppointmentRequestDto extends createZodDto(
  createGuestAppointmentRequestSchema,
) {}
export class CreateAppointmentResponseDto extends createZodDto(createAppointmentResponseSchema) {}
export class AppointmentResponseDto extends createZodDto(appointmentResponseSchema) {}
export class AppointmentListQueryDto extends createZodDto(appointmentListQuerySchema) {}
export class AppointmentListResponseDto extends createZodDto(appointmentListResponseSchema) {}
export class UpdateAppointmentRequestDto extends createZodDto(updateAppointmentRequestSchema) {}
export class ReasonRequestDto extends createZodDto(reasonRequestSchema) {}
export class OptionalReasonRequestDto extends createZodDto(optionalReasonRequestSchema) {}
export class CreateNoteRequestDto extends createZodDto(createNoteRequestSchema) {}
export class AppointmentNoteResponseDto extends createZodDto(appointmentNoteResponseSchema) {}
export class AppointmentNoteListResponseDto extends createZodDto(
  z.array(appointmentNoteResponseSchema),
) {}
export class AppointmentEventListResponseDto extends createZodDto(
  z.array(appointmentEventResponseSchema),
) {}
export class AppointmentIdParamDto extends createZodDto(z.object({ id: uuidSchema })) {}
export class GateCheckInRequestDto extends createZodDto(
  z.object({
    code: z
      .string()
      .trim()
      .min(4, { message: 'Podaj kod z kodu QR lub potwierdzenia.' })
      .max(16)
      .transform((v) => v.toUpperCase()),
  }),
) {}
export class AppointmentCalendarQueryDto extends createZodDto(appointmentCalendarQuerySchema) {}
export class AppointmentCalendarResponseDto extends createZodDto(
  appointmentCalendarResponseSchema,
) {}
