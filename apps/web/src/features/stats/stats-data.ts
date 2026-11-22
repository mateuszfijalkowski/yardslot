import type { LeadTimeBucket, StatsSummaryResponse } from '@yardslot/shared';
import { pl } from '../../i18n/pl';
import { addLocalDays } from '../../lib/time';

export type StatsPreset = 'last7' | 'last30' | 'last90' | 'next14';

const num = new Intl.NumberFormat('pl-PL');
/** Liczba w formacie polskim (spacja jako separator tysięcy). */
export const formatNumber = (n: number) => num.format(n);

export const leadTimeLabel = (bucket: LeadTimeBucket) => pl.stats.leadTime[bucket];

/** Zakres dni dla gotowego wyboru (dni lokalne placu, włącznie). */
export function presetRange(preset: StatsPreset, today: string): { from: string; to: string } {
  switch (preset) {
    case 'last7':
      return { from: addLocalDays(today, -6), to: today };
    case 'last30':
      return { from: addLocalDays(today, -29), to: today };
    case 'last90':
      return { from: addLocalDays(today, -89), to: today };
    case 'next14':
      return { from: today, to: addLocalDays(today, 13) };
  }
}

/** Który gotowy wybór odpowiada zakresowi (`null` = zakres własny). */
export function presetOf(from: string, to: string, today: string): StatsPreset | null {
  const presets: StatsPreset[] = ['last7', 'last30', 'last90', 'next14'];
  return (
    presets.find((p) => {
      const r = presetRange(p, today);
      return r.from === from && r.to === to;
    }) ?? null
  );
}

/** „Ładna” górna granica osi (1, 2, 5 × 10ⁿ) – linie siatki w okrągłych wartościach. */
export function niceMax(value: number): number {
  if (value <= 1) return 1;
  const exp = 10 ** Math.floor(Math.log10(value));
  const base = value / exp;
  const step = base <= 1 ? 1 : base <= 2 ? 2 : base <= 5 ? 5 : 10;
  return step * exp;
}

/** Zakres godzin mapy obłożenia: od pierwszej do ostatniej godziny z danymi (bez danych 6–21). */
export function occupancyHours(cells: StatsSummaryResponse['occupancy']): number[] {
  if (cells.length === 0) return Array.from({ length: 16 }, (_, i) => 6 + i);
  const hours = cells.map((c) => c.hour);
  const min = Math.min(...hours);
  const max = Math.max(...hours);
  return Array.from({ length: max - min + 1 }, (_, i) => min + i);
}

/** Procent z zaokrągleniem do całości (0 przy braku danych). */
export function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** Co który dzień podpisać na osi X, żeby etykiety się nie nakładały (~8 podpisów). */
export function labelStep(days: number): number {
  return Math.max(1, Math.ceil(days / 8));
}
