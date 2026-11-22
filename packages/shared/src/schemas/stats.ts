import { z } from 'zod';
import { isoDateSchema, uuidSchema } from './common.js';

/** Najdłuższy zakres statystyk (dni) – ogranicza koszt agregacji. */
export const STATS_MAX_RANGE_DAYS = 366;

/** `GET /stats/summary?from&to` – dni w strefie placu, włącznie. */
export const statsQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema })
  .refine((q) => q.to >= q.from, { path: ['to'], message: 'Data „do” nie może być przed „od”.' })
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 < STATS_MAX_RANGE_DAYS, {
    path: ['to'],
    message: `Zakres może mieć najwyżej ${STATS_MAX_RANGE_DAYS} dni.`,
  });
export type StatsQuery = z.infer<typeof statsQuerySchema>;

/** Wyprzedzenie rezerwacji: czas od utworzenia awizacji do jej startu. */
export const LeadTimeBucket = {
  UNDER_1_DAY: 'UNDER_1_DAY',
  DAYS_1_3: 'DAYS_1_3',
  DAYS_3_7: 'DAYS_3_7',
  OVER_7_DAYS: 'OVER_7_DAYS',
} as const;
export type LeadTimeBucket = (typeof LeadTimeBucket)[keyof typeof LeadTimeBucket];

const count = z.number().int().nonnegative();

/**
 * Panel statystyk. Awizacje „planowane” = bez odrzuconych i anulowanych
 * (zajmowały plac albo go zajmą). Wszystkie liczby dla wybranego zakresu dni.
 */
export const statsSummaryResponseSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  timezone: z.string(),
  totals: z.object({
    /** Awizacje planowane (bez odrzuconych i anulowanych). */
    appointments: count,
    vehicles: count,
    /** Średnia liczba aut na awizację planowaną (0 przy braku awizacji). */
    avgVehicles: z.number().nonnegative(),
    cancelled: count,
    rejected: count,
  }),
  /** Awizacje planowane dziennie wg typu – każdy dzień zakresu (także bez awizacji). */
  daily: z.array(z.object({ date: z.iso.date(), delivery: count, pickup: count })),
  /**
   * Mapa obłożenia: dzień tygodnia (1 = pn) × godzina – ile awizacji trwało w tej godzinie
   * (suma w zakresie). Tylko komórki z wartością > 0.
   */
  occupancy: z.array(
    z.object({
      weekday: z.number().int().min(1).max(7),
      hour: z.number().int().min(0).max(23),
      count,
    }),
  ),
  /** Punktualność awizacji, które już się odbyły: na czas / spóźnione / nie przyjechały. */
  punctuality: z.object({ onTime: count, late: count, noShow: count }),
  /** Pięć firm z największą liczbą awizacji planowanych. */
  topCarriers: z.array(
    z.object({ id: uuidSchema, name: z.string(), appointments: count, vehicles: count }),
  ),
  leadTime: z.array(z.object({ bucket: z.enum(LeadTimeBucket), count })),
  /** Kiedy policzono (odpowiedź może pochodzić z krótkiego cache). */
  generatedAt: z.iso.datetime(),
});
export type StatsSummaryResponse = z.infer<typeof statsSummaryResponseSchema>;
