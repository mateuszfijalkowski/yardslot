import { z } from 'zod';

/**
 * Wspólne klocki schematów. Komunikaty walidacji po polsku – API zwraca je w `details`,
 * a front może je pokazać wprost (reszta komunikatów: `z.config(z.locales.pl())`).
 */

export const uuidSchema = z.uuid({ message: 'Niepoprawny identyfikator.' });

/** Data kalendarzowa `YYYY-MM-DD` (dzień w strefie placu). */
export const isoDateSchema = z.iso.date({ message: 'Oczekiwano daty w formacie RRRR-MM-DD.' });

/** Moment w czasie z jawną strefą (`Z` lub `+01:00`). */
export const isoDateTimeSchema = z.iso.datetime({
  offset: true,
  message: 'Oczekiwano daty i godziny w formacie ISO 8601 ze strefą czasową.',
});

/** Godzina `HH:mm` w zakresie 00:00–24:00 (24:00 = koniec dnia). */
export const timeOfDaySchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/, {
  message: 'Oczekiwano godziny w formacie GG:MM.',
});

export function timeOfDayToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h! * 60 + m!;
}

export function minutesToTimeOfDay(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Tekst przycięty z obu stron, niepusty, z limitem długości. */
export function requiredText(max: number, label = 'Pole') {
  return z
    .string()
    .trim()
    .min(1, { message: `${label} jest wymagane.` })
    .max(max, { message: `${label} może mieć najwyżej ${max} znaków.` });
}

/** Tekst opcjonalny: pusty string traktujemy jak brak wartości. */
export function optionalText(max: number, label = 'Pole') {
  return z
    .string()
    .trim()
    .max(max, { message: `${label} może mieć najwyżej ${max} znaków.` })
    .transform((value) => (value.length === 0 ? undefined : value))
    .optional();
}

export const emailSchema = z
  .email({ message: 'Niepoprawny adres e-mail.' })
  .trim()
  .max(254)
  .transform((value) => value.toLowerCase());

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9 ()-]{6,19}$/, { message: 'Niepoprawny numer telefonu.' });

/** Numer rejestracyjny: wielkie litery i cyfry, bez spacji (normalizacja dla wyszukiwania). */
export const plateSchema = z
  .string()
  .transform((value) => value.replace(/[\s-]+/g, '').toUpperCase())
  .pipe(
    z.string().regex(/^[A-Z0-9]{2,12}$/, {
      message: 'Numer rejestracyjny: 2–12 liter lub cyfr.',
    }),
  );

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export function paginatedSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
  });
}

/** Format błędu API (422 walidacja, 409 konflikt, 401/403/404…). */
export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
