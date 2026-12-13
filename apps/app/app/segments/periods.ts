import { dayOfTime } from '@isostride/core/kernel';

/** The period presets of the segment editor (its own, not the rules': every route with the rules carried them). */
export const PERIOD_PRESETS = ['all', 'month', 'quarter', 'year'] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

/** The dates of a preset, counted from today: the last 30 days, the last 3 months (91 days), this year, or everything. */
export function presetDates(preset: PeriodPreset, now = new Date()): { dateFrom: string | null; dateTo: string | null } {
  const days = (n: number) => dayOfTime(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n).toISOString());
  if (preset === 'month') return { dateFrom: days(30), dateTo: null };
  if (preset === 'quarter') return { dateFrom: days(91), dateTo: null };
  if (preset === 'year') return { dateFrom: `${now.getFullYear()}-01-01`, dateTo: null };
  return { dateFrom: null, dateTo: null };
}
