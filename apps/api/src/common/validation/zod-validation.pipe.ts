import { type PipeTransform, type Type, UnprocessableEntityException } from '@nestjs/common';
import { createZodValidationPipe } from 'nestjs-zod';
import type { ZodError } from 'zod';

export interface FieldError {
  path: string;
  code: string;
  message: string;
}

/**
 * Globalny pipe walidacji oparty na schematach zod z `@yardslot/shared`.
 * Błąd walidacji = HTTP 422 w spójnym formacie API: `{ statusCode, code, message, details }`.
 * Komunikaty pól są na razie z zod (EN); polskie komunikaty dojdą w E1 (customError / mapa kodów).
 */
export const AppZodValidationPipe: Type<PipeTransform> = createZodValidationPipe({
  createValidationException: (error: unknown) => {
    const issues = (error as ZodError).issues;
    const details: FieldError[] = issues.map((issue) => ({
      path: issue.path.map(String).join('.'),
      code: issue.code,
      message: issue.message,
    }));
    return new UnprocessableEntityException({
      statusCode: 422,
      code: 'VALIDATION_FAILED',
      message: 'Przesłane dane są niepoprawne.',
      details,
    });
  },
});
