import {
  authSessionResponseSchema,
  changePasswordRequestSchema,
  currentUserSchema,
  loginRequestSchema,
} from '@yardslot/shared';
import { createZodDto } from 'nestjs-zod';

export class LoginRequestDto extends createZodDto(loginRequestSchema) {}
export class ChangePasswordRequestDto extends createZodDto(changePasswordRequestSchema) {}
export class AuthSessionResponseDto extends createZodDto(authSessionResponseSchema) {}
export class CurrentUserDto extends createZodDto(currentUserSchema) {}
