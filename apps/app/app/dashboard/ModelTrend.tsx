'use client';

import { useMemo, type ComponentProps } from 'react';
import { duration, pace } from '@isostride/core/format';
import { number, paceUnit, t } from '@isostride/core/i18n';
import type { RunsIndex } from '@isostride/core/kernel';
import {
  EF_TREND_DAYS, HR_VO2_MEDIAN_DAYS, efficiencyRuns, hrVo2Runs, markersOverTime, seilerByWeek, trailingMean, vdotOverTime, weeklyLoad, weeksUpTo,
  type FormDay, type LoadSummary, type ModelKey, type PerformanceNow,
} from '@isostride/core/load';
import { valuesAtOf, zoneColor, type SettingsFile } from '@isostride/core/settings';
import { TimeChart } from '../performance/TimeChart';

/** The models with a history to draw; the bests' evidence and Uth's ratio are one figure, not a value a week. */
const DRAWN = new Set<ModelKey>(['load', 'form', 'acwr', 'weekly', 'intensity', 'cs', 'cp', 'predictions', 'vdot', 'ef', 'decoupling', 'vo2hr', 'fittedHr', 'fittedVdot']);
export const hasTrend = (key: ModelKey) => DRAWN.has(key);
/** The height it is drawn at before the tile gives it more (FillRoom), px. */
export const TREND_HEIGHT = 150;
/** The stretch shown: half a year, in weeks and in days. */
const WEEKS = 26;
const DAYS = WEEKS * 7;
/** The guides of the views of Fitness: the band of steady build-up (Gabbett 2016), Foster's monotony, Friel's decoupling. */
const ACWR_BAND: [number, number] = [0.8, 1.3];
const MONOTONY_HIGH = 2;
const DECOUPLING_GOOD = 5;

const noon = (d: string) => new Date(`${d}T12:00:00`).getTime();
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

export interface TrendData { runs: RunsIndex['runs']; summaries: Record<string, LoadSummary>; settings: SettingsFile; days: FormDay[]; today: string; now: PerformanceNow }

/** A model's value over the last half year, under its value now on its tile: the chart of its view of Fitness, in small. */
export function ModelTrend({ model, title, data }: { model: ModelKey; title: string; data: TrendData }) {
  const chart = useMemo(() => chartOf(model, data), [model, data]);
  if (!chart || !chart.times.length) return null;
  return <TimeChart label={t('{model}, the last half year', { model: title })} height={TREND_HEIGHT} {...chart} />;
}

type Chart = Omit<ComponentProps<typeof TimeChart>, 'label' | 'height'>;

function chartOf(model: ModelKey, { runs, summaries, settings, days, today, now }: TrendData): Chart | null {
  const at = valuesAtOf(settings);
  const recent = days.slice(-DAYS);
  const from = recent[0]?.date ?? today;
  const whole = (v: number, _s: unknown, d: number) => number(v, d);
  if (model === 'load' || model === 'weekly') {
    const weeks = weeksUpTo(weeklyLoad(days), today, WEEKS);
    const times = weeks.map((w) => noon(w.start));
    return model === 'load'
      ? { times, zero: true, series: [{ key: 'load', label: t('load'), color: 'var(--series-1)', kind: 'bar', values: weeks.map((w) => w.load) }], format: (v) => `${number(Math.round(v))} ${now.loadUnit}`, tick: whole }
      : { times, guide: { value: MONOTONY_HIGH, label: number(MONOTONY_HIGH) }, series: [{ key: 'monotony', label: t('monotony'), color: 'var(--series-4)', kind: 'line', values: weeks.map((w) => w.monotony) }], format: (v) => number(v, 2), tick: (v, _s, d) => number(v, Math.max(1, d)) };
  }
  if (model === 'form') return {
    times: recent.map((d) => noon(d.date)), format: (v) => number(Math.round(v)), tick: whole,
    series: [
      { key: 'fitness', label: t('fitness (CTL)'), color: 'var(--series-1)', kind: 'line', values: recent.map((d) => d.fitness) },
      { key: 'fatigue', label: t('fatigue (ATL)'), color: 'var(--series-2)', kind: 'line', values: recent.map((d) => d.fatigue) },
    ],
  };
  if (model === 'acwr') return { times: recent.map((d) => noon(d.date)), band: ACWR_BAND, series: [{ key: 'acwr', label: t('acute:chronic'), color: 'var(--series-4)', kind: 'line', values: recent.map((d) => d.acwr) }], format: (v) => number(v, 2), tick: (v, _s, d) => number(v, Math.max(1, d)) };
  if (model === 'intensity') {
    const weeks = weeksUpTo(seilerByWeek(runs, summaries, now.maxHr, (s) => at(s).maxHr), today, WEEKS);
    return {
      times: weeks.map((w) => noon(w.start)), format: (v) => `${number(v, 1)} h`, tick: (v) => `${number(v)} h`,
      series: [t('low'), t('moderate'), t('high')].map((label, k) => ({ key: `s${k}`, label, stack: 'shares', kind: 'bar', color: zoneColor(k, 3), values: weeks.map((w) => (w.seconds[k] ?? 0) / 3600) })),
    };
  }
  if (model === 'cs' || model === 'cp' || model === 'predictions' || model === 'vdot') {
    const weeks = markersOverTime(runs, summaries, today, settings.performance.curve).slice(-WEEKS);
    const times = weeks.map((w) => noon(w.end));
    if (model === 'cs') return { times, invert: true, series: [{ key: 'cs', label: t('critical speed'), color: 'var(--series-1)', kind: 'line', values: weeks.map((w) => (w.cs ? 1000 / w.cs : null)) }], format: (v) => `${pace(1000 / v)} ${paceUnit()}`, tick: (v) => pace(1000 / v) };
    if (model === 'cp') return { times, series: [{ key: 'cp', label: t('critical power'), color: 'var(--series-2)', kind: 'line', values: weeks.map((w) => w.cp) }], format: (v) => `${number(Math.round(v))} W`, tick: whole };
    if (model === 'vdot') return { times, series: [{ key: 'vdot', label: 'VDOT', color: 'var(--series-1)', kind: 'line', values: vdotOverTime(weeks).map((w) => w.vdot) }], format: (v) => `${number(v, 1)} ml/kg/min`, tick: whole };
    // One distance: 5 km to the half on one scale are flat lines.
    return { times, invert: true, note: '10 km', series: [{ key: 'p10', label: '10 km', color: 'var(--series-2)', kind: 'line', values: weeks.map((w) => { const s = w.predictions.find((p) => p.distance === 10000)?.seconds; return s ? s / 60 : null; }) }], format: (v) => duration(Math.round(v * 60)), tick: (v, _s, d) => `${number(v, d)}′` };
  }
  if (model === 'ef' || model === 'decoupling') {
    const points = efficiencyRuns(runs, summaries, now.maxHr, (s) => at(s).maxHr);
    if (model === 'decoupling') {
      const long = points.filter((p) => p.decoupling !== null && p.startTime >= from);
      return { times: long.map((p) => Date.parse(p.startTime)), zero: true, guide: { value: DECOUPLING_GOOD, label: `${number(DECOUPLING_GOOD)} %` }, series: [{ key: 'dec', label: t('decoupling'), color: 'var(--series-4)', kind: 'dots', values: long.map((p) => p.decoupling) }], format: (v) => `${number(v, 1)} %`, tick: (v) => `${number(v)} %` };
    }
    const trend = trailingMean(points, (p) => (p.easy ? p.ef : null), EF_TREND_DAYS);
    const shown = points.map((p, i) => ({ p, mean: trend[i] })).filter(({ p }) => p.startTime >= from);
    return {
      times: shown.map(({ p }) => Date.parse(p.startTime)), format: (v) => `${number(v, 2)} ${t('m/beat')}`, tick: (v) => number(v, 2),
      series: [
        { key: 'ef', label: t('run (filled: easy)'), color: 'var(--series-1)', kind: 'dots', values: shown.map(({ p }) => p.ef), hollow: shown.map(({ p }) => !p.easy) },
        { key: 'trend', label: t('easy runs, {days}-day mean', { days: EF_TREND_DAYS }), color: 'var(--series-2)', kind: 'line', values: shown.map((x) => x.mean) },
      ],
    };
  }
  if (model === 'vo2hr') {
    if (!now.maxHr) return null;
    const all = hrVo2Runs(runs, summaries, now.restHr, now.maxHr, (s) => { const v = at(s); return { restHr: v.restHr, maxHr: v.maxHr }; }).map((p) => ({ ...p, time: Date.parse(p.startTime) }));
    const shown = all.filter((p) => p.startTime >= from);
    return {
      times: shown.map((p) => p.time), format: (v) => `${number(v, 1)} ml/kg/min`, tick: whole,
      series: [
        { key: 'hr', label: t('run'), color: 'var(--series-2)', kind: 'dots', values: shown.map((p) => p.vo2max) },
        { key: 'median', label: t('{days}-day median', { days: HR_VO2_MEDIAN_DAYS }), color: 'var(--series-3)', kind: 'line', values: shown.map((p) => median(all.filter((q) => q.time <= p.time && q.time > p.time - HR_VO2_MEDIAN_DAYS * 86_400_000).map((q) => q.vo2max))) },
      ],
    };
  }
  const fit = model === 'fittedHr' ? now.fitted.hr : model === 'fittedVdot' ? now.fitted.vdot : null;
  if (!fit) return null;
  const fitted = fit.fitted.filter((p) => p.date >= from);
  return {
    times: [...fitted, ...fit.projection].map((p) => noon(p.date)), format: (v) => number(v, 1), tick: whole,
    series: [
      { key: 'model', label: t('model'), color: 'var(--series-2)', kind: 'line', values: [...fitted.map((p) => p.value), ...fit.projection.map(() => null)] },
      { key: 'rest', label: t('if you rest from today'), color: 'var(--series-3)', kind: 'line', values: [...fitted.map(() => null), ...fit.projection.map((p) => p.value)] },
    ],
  };
}
