'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { number, paceUnit, t, toPace } from '@isostride/core/i18n';
import { minSec, type RunsIndex } from '@isostride/core/kernel';
import { HR_VO2_MEDIAN_DAYS, autoMaxHr, criticalByRun, hrVo2Now, hrVo2Runs, type LoadSummary } from '@isostride/core/load';
import type { MeasureKind, Measurement, SettingsFile, ValuesAt } from '@isostride/core/settings';
import { KIND, dayShort, measureHref, valueText } from '../measures/Measures';
import { TimeChart, type TimeSeries } from './TimeChart';

/** The views of the Measurements tab: the heart rates, the thresholds, the body. */
export type MeasuredPart = 'hr' | 'thresholds' | 'body';
type Kind = Exclude<MeasureKind, 'zones'>;
// i18n-ignore
const PARTS: Record<MeasuredPart, Kind[]> = { hr: ['restHr', 'maxHr', 'lthr', 'aerobicHr'], thresholds: ['thresholdPace', 'thresholdPower', 'lthr', 'aerobicHr'], body: ['weight', 'vo2max'] };
/**
 * The lactate thresholds a model gives when none is measured: shares of the maximum heart rate, Seiler's
 * bands as the intensity model reads them (core/load/assumptions: "Your thresholds lie near 82 % and 87 %
 * of your maximum"); a population figure, said so.
 */
const LT_SHARE = { lthr: 0.87, aerobicHr: 0.82 } as const;

const MINUTE = 60_000;
const DAY = 86_400_000;
const noon = (day: string) => Date.parse(`${day}T12:00:00`);
interface Entry { day: string; time: number; value: number }
interface Point { time: number; value: number }
/** Where a value shown comes from: measured in the Log, given by a model, or the runs. */
type Origin = { of: 'measured'; day: string } | { of: 'model'; how: string } | { of: 'runs'; how: string };

/** The entries of one value up to today that hold a number (the maximum left to the runs has none), in the order of their days. */
const entriesOf = (ms: Measurement[], kind: Kind, today: string): Entry[] =>
  ms.filter((m) => m.kind === kind && typeof m.value === 'number' && m.day <= today).map((m) => ({ day: m.day, time: noon(m.day), value: m.value as number }));

/**
 * The points of a chart of values that hold from their day: each entry's time, the minute before it (so
 * a line steps there, from the value before to the new one), the other times given, and today's end.
 */
function stepTimes(series: Entry[][], others: number[], today: string): number[] {
  const set = new Set<number>(others);
  for (const s of series) for (const e of s) { set.add(e.time); set.add(e.time - MINUTE); }
  set.add(noon(today));
  return [...set].sort((a, b) => a - b);
}
/** The value held at each time: that of the last entry begun by then; none before the first. */
const heldAt = (entries: Entry[], times: number[]): (number | null)[] => times.map((at) => { let v: number | null = null; for (const e of entries) { if (e.time <= at) v = e.value; else break; } return v; });
/** A line of a measured value: it holds between its entries, which are marked. */
const measuredLine = (kind: Kind, entries: Entry[], times: number[]): TimeSeries =>
  ({ key: kind, label: t(KIND[kind].name), color: KIND[kind].color, kind: 'line', values: heldAt(entries, times), marks: times.map((at) => entries.some((e) => e.time === at)) });
/** A value a model gives at some of the times, as a dashed line among the measured ones. */
const modelLine = (key: string, label: string, color: string, points: Point[], times: number[]): TimeSeries =>
  ({ key, label, color, kind: 'line', dashed: true, values: times.map((at) => points.find((p) => p.time === at)?.value ?? null) });
const last = <T,>(xs: T[]): T | undefined => xs[xs.length - 1];

/**
 * What the runner measured of themself over time (the runner wanted to see how values such as weight changed
 * over time, and chose a tab of measurements on Performance for it): the Log's entries of each
 * value as a line that holds from one entry to the next, the entries marked, the value now and since when.
 * A value not measured is shown as a model gives it, and said so (marked as measured or deduced by a
 * model, the lactate threshold for one): the thresholds from the critical speed and power of the
 * runs, the lactate thresholds as Seiler's shares of the maximum, VO2max from heart rate, the maximum from
 * the runs; a model's line is dashed. A mark clicked opens its day in the Log.
 */
export function MeasuredTab({ part, runs, summaries, settings, today, at }: { part: MeasuredPart; runs: RunsIndex['runs']; summaries: Record<string, LoadSummary>; settings: SettingsFile; today: string; at?: ValuesAt }) {
  const router = useRouter();
  const ms = settings.measurements ?? [];
  const kinds = PARTS[part];
  const entries = useMemo(() => Object.fromEntries(kinds.map((k) => [k, entriesOf(ms, k, today)])) as Record<Kind, Entry[]>, [ms, kinds, today]);
  const runTimes = useMemo(() => runs.map((r) => Date.parse(r.startTime)).filter(Number.isFinite).sort((a, b) => a - b), [runs]);
  const maxInRuns = autoMaxHr(Object.values(summaries));
  // What the models give, at each run: the critical speed (as a pace) and power, VO2max from heart rate (its running median).
  const byRuns = useMemo(() => {
    const series = (byRun: Record<string, number | null>, as: (v: number) => number): Point[] => runs.filter((r) => byRun[r.id] != null).map((r) => ({ time: Date.parse(r.startTime), value: as(byRun[r.id] as number) })).sort((a, b) => a.time - b.time);
    const speed = part === 'thresholds' ? series(criticalByRun(runs, summaries, 'speed'), (v) => 1000 / v) : [];
    const power = part === 'thresholds' ? series(criticalByRun(runs, summaries, 'power'), (v) => v) : [];
    const maxHr = settings.performance.maxHr ?? maxInRuns;
    const perRun = part === 'body' && maxHr ? hrVo2Runs(runs, summaries, settings.performance.restHr, maxHr, at && ((s) => { const v = at(s); return { restHr: v.restHr, maxHr: v.maxHr }; })) : [];
    const vo2: Point[] = perRun.map((p, i) => {
      const time = Date.parse(p.startTime);
      const window = perRun.filter((q, j) => j <= i && Date.parse(q.startTime) > time - HR_VO2_MEDIAN_DAYS * DAY).map((q) => q.vo2max).sort((a, b) => a - b);
      return { time, value: window[Math.floor(window.length / 2)] };
    });
    return { speed, power, vo2, vo2Now: hrVo2Now(perRun, today).value };
  }, [part, runs, summaries, settings, maxInRuns, at, today]);
  // The maximum heart rate over time: measured where it is, else the runs' (a model's lactate thresholds follow it).
  const maxLine = (times: number[]) => heldAt(entries.maxHr ?? [], times).map((v) => v ?? maxInRuns);
  const ltPoints = (kind: 'lthr' | 'aerobicHr', times: number[]): Point[] => { const m = maxLine(times); return times.flatMap((time, i) => (m[i] === null ? [] : [{ time, value: Math.round(m[i]! * LT_SHARE[kind]) }])); };

  // Each value of the view now, and where it comes from; none when neither measured nor given.
  const shown = kinds.flatMap((k): { kind: Kind; value: number; origin: Origin }[] => {
    const e = last(entries[k]);
    if (e) return [{ kind: k, value: e.value, origin: { of: 'measured', day: e.day } }];
    const maxNow = settings.performance.maxHr ?? maxInRuns;
    if (k === 'maxHr' && maxInRuns) return [{ kind: k, value: maxInRuns, origin: { of: 'runs', how: t('the highest heart rate held in your runs') } }];
    if ((k === 'lthr' || k === 'aerobicHr') && maxNow) return [{ kind: k, value: Math.round(maxNow * LT_SHARE[k]), origin: { of: 'model', how: t('{share} % of your maximum heart rate (Seiler)', { share: Math.round(LT_SHARE[k] * 100) }) } }];
    if (k === 'thresholdPace' && byRuns.speed.length) return [{ kind: k, value: last(byRuns.speed)!.value, origin: { of: 'model', how: t('the critical speed of your runs (Monod–Scherrer)') } }];
    if (k === 'thresholdPower' && byRuns.power.length) return [{ kind: k, value: last(byRuns.power)!.value, origin: { of: 'model', how: t('the critical power of your runs (Monod–Scherrer)') } }];
    if (k === 'vo2max' && byRuns.vo2Now !== null) return [{ kind: k, value: byRuns.vo2Now, origin: { of: 'model', how: `${t('VO2max from heart rate')} · ${t('{days}-day median', { days: HR_VO2_MEDIAN_DAYS })}` } }];
    return [];
  });
  if (!shown.length) {
    return (
      <div className="card empty">
        {t('Nothing measured here yet.')} <Link href={measureHref(kinds[0])}>{t('Add a measurement')}</Link>
      </div>
    );
  }
  const measured = (k: Kind) => entries[k].length > 0;
  // A mark clicked: the entry's day in the Log.
  const pick = (times: number[]) => (i: number) => { const e = kinds.flatMap((k) => entries[k]).find((x) => x.time === times[i]); if (e) router.push(`/?day=${e.day}`); };
  const pace = (v: number) => `${minSec(toPace(v))} ${paceUnit()}`;
  /** A chart of some values of the view: the measured lines, and the models' dashed lines for those not measured. */
  const chart = (label: string, these: Kind[], models: { for: Kind; key: string; label: string; color: string; points: (times: number[]) => Point[]; at: number[] }[], format: (v: number) => string, invert = false, guide?: { value: number; label: string }) => {
    const lines = these.filter(measured);
    const given = models.filter((m) => !measured(m.for) && m.at.length);
    if (!lines.length && !given.length) return null;
    const times = stepTimes(lines.map((k) => entries[k]), given.flatMap((m) => m.at), today);
    return (
      <div key={label}>
        <h3 className="chart-title">{label}</h3>
        <TimeChart label={label} times={times} height={240} invert={invert} guide={guide} onPick={pick(times)}
          series={[...lines.map((k) => measuredLine(k, entries[k], times)), ...given.map((m) => modelLine(m.key, m.label, m.color, m.points(times), times))]}
          format={format} tick={(v, _s, d) => (invert ? minSec(toPace(v)) : number(v, d))} />
      </div>
    );
  };
  // The span of the runs, for a model's line where nothing is measured: its first run and today.
  const span = runTimes.length ? [runTimes[0]] : [];
  const lt = (k: 'lthr' | 'aerobicHr', label: string) => ({ for: k, key: `${k}-model`, label, color: KIND[k].color, points: (times: number[]) => ltPoints(k, times), at: span });
  return (
    <div className="card chart">
      <dl className="form-figures" aria-label={t('Measured now')}>
        {shown.map(({ kind, value, origin }) => (
          <div key={kind} data-origin={origin.of}>
            <dt>{t(KIND[kind].name)}</dt>
            <dd className="tnum">{valueText(kind, undefined, value)}</dd>
            <dd className="muted sub measured-since">
              <span className="measured-badge small">{origin.of === 'measured' ? t('measured · since {day}', { day: dayShort(origin.day) }) : origin.of === 'model' ? t('from the model') : t('from the runs')}</span>
              {origin.of !== 'measured' && <span>{origin.how}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {part === 'hr' && chart(t('Heart rates over time'), kinds, [lt('lthr', t('LTHR from the model')), lt('aerobicHr', t('LT1 from the model'))], (v) => `${number(Math.round(v))} bpm`, false, maxInRuns ? { value: maxInRuns, label: t('max in the runs {value}', { value: number(maxInRuns) }) } : undefined)}
      {part === 'thresholds' && (
        <>
          <div className="chart-split">
            {chart(t('Threshold pace over time'), ['thresholdPace'], [{ for: 'thresholdPace', key: 'cs', label: t('critical speed from the runs'), color: 'var(--series-4)', points: () => byRuns.speed, at: byRuns.speed.map((p) => p.time) }], pace, true)}
            {chart(t('Critical power over time'), ['thresholdPower'], [{ for: 'thresholdPower', key: 'cp', label: t('critical power from the runs'), color: 'var(--series-2)', points: () => byRuns.power, at: byRuns.power.map((p) => p.time) }], (v) => `${number(Math.round(v))} W`)}
          </div>
          {chart(t('Lactate thresholds over time'), ['lthr', 'aerobicHr'], [lt('lthr', t('LTHR from the model')), lt('aerobicHr', t('LT1 from the model'))], (v) => `${number(Math.round(v))} bpm`)}
        </>
      )}
      {part === 'body' && (
        <div className="chart-split">
          {chart(t('Body weight over time'), ['weight'], [], (v) => `${number(v, 1)} kg`)}
          {chart(t('VO2max over time'), ['vo2max'], [{ for: 'vo2max', key: 'vo2hr', label: t('VO2max from heart rate'), color: 'var(--series-3)', points: () => byRuns.vo2, at: byRuns.vo2.map((p) => p.time) }], (v) => `${number(v, 1)} ml/kg/min`)}
        </div>
      )}
      <p className="chart-note">{t('A mark clicked opens its day in the Log.')}</p>
    </div>
  );
}
