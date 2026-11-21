import { z } from 'zod';
import { UserRole } from '../enums/index.js';
import { userRoleSchema } from './auth.js';
import {
  emailSchema,
  paginatedSchema,
  paginationQuerySchema,
  requiredText,
  uuidSchema,
} from './common.js';

/** `GET /admin/users` – filtry listy użytkowników. */
export const adminUserListQuerySchema = paginationQuerySchema.extend({
  role: userRoleSchema.optional(),
  /** E-mail, imię lub nazwisko (fragment, bez rozróżniania wielkości liter). */
  q: z.string().trim().max(100).optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>;

export const adminUserResponseSchema = z.object({
  id: uuidSchema,
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  role: userRoleSchema,
  carrierCompany: z.object({ id: uuidSchema, name: z.string() }).nullable(),
  isActive: z.boolean(),
  mustChangePassword: z.boolean(),
  /** Konto zablokowane po nieudanych logowaniach (do tej chwili). */
  lockedUntil: z.iso.datetime().nullable(),
  lastLoginAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type AdminUserResponse = z.infer<typeof adminUserResponseSchema>;

export const adminUserListResponseSchema = paginatedSchema(adminUserResponseSchema);
export type AdminUserListResponse = z.infer<typeof adminUserListResponseSchema>;

/** Przewoźnik musi należeć do firmy; personel – nie. */
function checkCarrierCompany(
  value: { role?: UserRole | undefined; carrierCompanyId?: string | null | undefined },
  ctx: z.RefinementCtx,
): void {
  if (value.role === UserRole.CARRIER && !value.carrierCompanyId) {
    ctx.addIssue({
      code: 'custom',
      path: ['carrierCompanyId'],
      message: 'Wybierz firmę przewozową, do której należy konto przewoźnika.',
    });
  }
}

/** `POST /admin/users` – hasło tymczasowe generuje serwer (zwracane raz, zmiana przy 1. logowaniu). */
export const createUserRequestSchema = z
  .object({
    email: emailSchema,
    firstName: requiredText(100, 'Imię'),
    lastName: requiredText(100, 'Nazwisko'),
    role: userRoleSchema,
    carrierCompanyId: uuidSchema.nullable().optional(),
  })
  .superRefine(checkCarrierCompany);
export type CreateUserRequest = z.infer<typeof createUserRequestSchema>;

/** `PATCH /admin/users/:id`. */
export const updateUserRequestSchema = z
  .object({
    firstName: requiredText(100, 'Imię').optional(),
    lastName: requiredText(100, 'Nazwisko').optional(),
    role: userRoleSchema.optional(),
    carrierCompanyId: uuidSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((value) => value !== undefined), {
    message: 'Brak zmian do zapisania.',
  });
export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;

/** Odpowiedź z hasłem tymczasowym – pokazywanym administratorowi jeden raz. */
export const temporaryPasswordResponseSchema = z.object({
  user: adminUserResponseSchema,
  temporaryPassword: z.string(),
});
export type TemporaryPasswordResponse = z.infer<typeof temporaryPasswordResponseSchema>;
