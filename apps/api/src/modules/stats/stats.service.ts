import { Injectable } from '@nestjs/common';
import { type LeadTimeBucket, type StatsQuery, type StatsSummaryResponse } from '@yardslot/shared';
import { ClockService } from '../../common/clock/clock.js';
import { eachLocalDate, localDayBounds } from '../availability/domain/local-time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { YardsService } from '../yards/yards.service.js';
import { StatsCache } from './stats-cache.js';

/** Statusy, które nie zajmowały placu – poza „awizacjami planowanymi”. */
const NOT_PLANNED = ['REJECTED', 'CANCELLED'];

const LEAD_TIME_ORDER: LeadTimeBucket[] = ['UNDER_1_DAY', 'DAYS_1_3', 'DAYS_3_7', 'OVER_7_DAYS'];

/**
 * Panel statystyk: agregacje w SQL (`$queryRaw` z parametrami – bez
 * sklejania tekstu zapytania), dni i godziny w strefie placu, wynik w krótkim cache Redis.
 */
@Injectable()
export class StatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly yards: YardsService,
    private readonly cache: StatsCache,
    private readonly clock: ClockService,
  ) {}

  async summary(query: StatsQuery): Promise<StatsSummaryResponse> {
    const yard = await this.yards.resolveDefault();
    return this.cache.getOrCompute(`${yard.id}:${query.from}:${query.to}`, () =>
      this.compute(yard.id, yard.timezone, query),
    );
  }

  private async compute(
    yardId: string,
    tz: string,
    query: StatsQuery,
  ): Promise<StatsSummaryResponse> {
    const start = localDayBounds(query.from, tz).start;
    const end = localDayBounds(query.to, tz).end;
    const db = this.prisma;

    const [totals, daily, occupancy, punctuality, topCarriers, leadTime] = await Promise.all([
      db.$queryRaw<
        { appointments: number; vehicles: number; cancelled: number; rejected: number }[]
      >`
        SELECT
          count(*) FILTER (WHERE "status"::text <> ALL(${NOT_PLANNED}))::int AS appointments,
          coalesce(sum("vehicleCount") FILTER (WHERE "status"::text <> ALL(${NOT_PLANNED})), 0)::int AS vehicles,
          count(*) FILTER (WHERE "status" = 'CANCELLED')::int AS cancelled,
          count(*) FILTER (WHERE "status" = 'REJECTED')::int AS rejected
        FROM "Appointment"
        WHERE "yardId" = ${yardId}::uuid AND "startAt" >= ${start} AND "startAt" < ${end}`,

      db.$queryRaw<{ date: string; type: 'DELIVERY' | 'PICKUP'; count: number }[]>`
        SELECT to_char(("startAt" AT TIME ZONE ${tz})::date, 'YYYY-MM-DD') AS date,
               "type"::text AS type, count(*)::int AS count
        FROM "Appointment"
        WHERE "yardId" = ${yardId}::uuid AND "startAt" >= ${start} AND "startAt" < ${end}
          AND "status"::text <> ALL(${NOT_PLANNED})
        GROUP BY 1, 2`,

      // Obłożenie: każda godzina, w której awizacja trwała (start zaokrąglony w dół do pełnej
      // godziny, koniec wyłącznie) – w czasie lokalnym placu.
      db.$queryRaw<{ weekday: number; hour: number; count: number }[]>`
        SELECT extract(isodow FROM h)::int AS weekday, extract(hour FROM h)::int AS hour,
               count(*)::int AS count
        FROM "Appointment" a,
          generate_series(
            date_trunc('hour', a."startAt" AT TIME ZONE ${tz}),
            (a."endAt" AT TIME ZONE ${tz}) - interval '1 second',
            interval '1 hour'
          ) AS h
        WHERE a."yardId" = ${yardId}::uuid AND a."startAt" >= ${start} AND a."startAt" < ${end}
          AND a."status"::text <> ALL(${NOT_PLANNED})
        GROUP BY 1, 2`,

      db.$queryRaw<{ onTime: number; late: number; noShow: number }[]>`
        SELECT
          count(*) FILTER (WHERE "status" IN ('CHECKED_IN', 'COMPLETED') AND NOT "arrivedLate")::int AS "onTime",
          count(*) FILTER (WHERE "status" IN ('CHECKED_IN', 'COMPLETED') AND "arrivedLate")::int AS late,
          count(*) FILTER (WHERE "status" = 'NO_SHOW')::int AS "noShow"
        FROM "Appointment"
        WHERE "yardId" = ${yardId}::uuid AND "startAt" >= ${start} AND "startAt" < ${end}`,

      db.$queryRaw<{ id: string; name: string; appointments: number; vehicles: number }[]>`
        SELECT c."id", c."name", count(*)::int AS appointments,
               sum(a."vehicleCount")::int AS vehicles
        FROM "Appointment" a JOIN "CarrierCompany" c ON c."id" = a."carrierCompanyId"
        WHERE a."yardId" = ${yardId}::uuid AND a."startAt" >= ${start} AND a."startAt" < ${end}
          AND a."status"::text <> ALL(${NOT_PLANNED})
        GROUP BY c."id", c."name"
        ORDER BY appointments DESC, vehicles DESC, c."name"
        LIMIT 5`,

      db.$queryRaw<{ bucket: LeadTimeBucket; count: number }[]>`
        SELECT CASE
                 WHEN lead < interval '1 day' THEN 'UNDER_1_DAY'
                 WHEN lead < interval '3 days' THEN 'DAYS_1_3'
                 WHEN lead < interval '7 days' THEN 'DAYS_3_7'
                 ELSE 'OVER_7_DAYS'
               END AS bucket,
               count(*)::int AS count
        FROM (
          SELECT "startAt" - "createdAt" AS lead FROM "Appointment"
          WHERE "yardId" = ${yardId}::uuid AND "startAt" >= ${start} AND "startAt" < ${end}
            AND "status"::text <> ALL(${NOT_PLANNED})
        ) t
        GROUP BY 1`,
    ]);

    const t = totals[0] ?? { appointments: 0, vehicles: 0, cancelled: 0, rejected: 0 };
    const byDay = new Map<string, { delivery: number; pickup: number }>();
    for (const row of daily) {
      const day = byDay.get(row.date) ?? { delivery: 0, pickup: 0 };
      day[row.type === 'DELIVERY' ? 'delivery' : 'pickup'] = row.count;
      byDay.set(row.date, day);
    }
    const leadCounts = new Map(leadTime.map((r) => [r.bucket, r.count]));

    return {
      from: query.from,
      to: query.to,
      timezone: tz,
      totals: {
        ...t,
        avgVehicles: t.appointments ? Math.round((t.vehicles / t.appointments) * 100) / 100 : 0,
      },
      daily: eachLocalDate(query.from, query.to).map((date) => ({
        date,
        ...(byDay.get(date) ?? { delivery: 0, pickup: 0 }),
      })),
      occupancy: occupancy.sort((a, b) => a.weekday - b.weekday || a.hour - b.hour),
      punctuality: punctuality[0] ?? { onTime: 0, late: 0, noShow: 0 },
      topCarriers,
      leadTime: LEAD_TIME_ORDER.map((bucket) => ({ bucket, count: leadCounts.get(bucket) ?? 0 })),
      generatedAt: this.clock.now().toISOString(),
    };
  }
}
