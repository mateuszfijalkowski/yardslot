import { z } from 'zod';
import { UserRole } from '../enums/index.js';
import { emailSchema, uuidSchema } from './common.js';

/**
 * Polityka haseł wg OWASP ASVS (V2.1): długość zamiast reguł złożoności,
 * min. 12 znaków, maks. 128 (limit chroni przed DoS przy hashowaniu).
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, {
    message: `Hasło musi mieć co najmniej ${PASSWORD_MIN_LENGTH} znaków.`,
  })
  .max(PASSWORD_MAX_LENGTH, {
    message: `Hasło może mieć najwyżej ${PASSWORD_MAX_LENGTH} znaków.`,
  });

export const loginRequestSchema = z.object({
  email: emailSchema,
  // Przy logowaniu nie stosujemy polityki – tylko limit długości.
  password: z.string().min(1, { message: 'Hasło jest wymagane.' }).max(PASSWORD_MAX_LENGTH),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const changePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1, { message: 'Podaj obecne hasło.' }).max(PASSWORD_MAX_LENGTH),
    newPassword: newPasswordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    path: ['newPassword'],
    message: 'Nowe hasło musi różnić się od obecnego.',
  });
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const userRoleSchema = z.enum(UserRole);

export const currentUserSchema = z.object({
  id: uuidSchema,
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  role: userRoleSchema,
  carrierCompanyId: uuidSchema.nullable(),
  /** Hasło nadane przez admina – do czasu zmiany dostępne są tylko /auth/me, zmiana hasła i wylogowanie. */
  mustChangePassword: z.boolean(),
});
export type CurrentUser = z.infer<typeof currentUserSchema>;

export const authSessionResponseSchema = z.object({
  user: currentUserSchema,
  /** Kiedy wygasa access token – front może odświeżyć sesję z wyprzedzeniem. */
  accessTokenExpiresAt: z.iso.datetime(),
});
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;
