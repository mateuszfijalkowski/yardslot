import { z } from 'zod';
import { checkVin } from '../vin/vin.js';

const VIN_ERROR_MESSAGES = {
  empty: 'VIN jest wymagany.',
  length: 'VIN musi mieć dokładnie 17 znaków.',
  characters: 'VIN może zawierać tylko cyfry i litery bez I, O, Q.',
} as const;

/** Pojedynczy VIN: normalizacja + twarda walidacja formatu (cyfra kontrolna nie blokuje). */
export const vinSchema = z.string().transform((raw, ctx) => {
  const { normalized, error } = checkVin(raw);
  if (error) {
    ctx.addIssue({
      code: 'custom',
      message: VIN_ERROR_MESSAGES[error],
      params: { vinError: error },
    });
    return z.NEVER;
  }
  return normalized;
});

/** Lista VIN-ów bez duplikatów (limit długości pilnuje dodatkowo reguła placu). */
export const vinListSchema = z
  .array(vinSchema)
  .max(100)
  .superRefine((vins, ctx) => {
    const seen = new Map<string, number>();
    vins.forEach((vin, index) => {
      if (seen.has(vin)) {
        ctx.addIssue({
          code: 'custom',
          path: [index],
          message: `VIN powtarza się na liście (pozycja ${seen.get(vin)! + 1}).`,
          params: { vinError: 'duplicate' },
        });
      } else {
        seen.set(vin, index);
      }
    });
  });
