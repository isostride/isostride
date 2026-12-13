'use client';

import { useMemo } from 'react';
import { number, t } from '@isostride/core/i18n';
import type { RunsIndex } from '@isostride/core/kernel';
import { HR_VO2_MEDIAN_DAYS, autoMaxHr, hrVo2Now, hrVo2Runs, uthVo2max, type LoadSummary } from '@isostride/core/load';
import type { Measurement, PerformanceSettings, ValuesAt } from '@isostride/core/settings';
import { TimeChart } from './TimeChart';

const DAY = 86_400_000;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

/**
 * VO2max from heart rate (requirement "VO2max estimates"): the estimate of each run that is long
 * and hard enough, its running median, and Uth's ratio for reference; beside them the VO2max the runner
 * measured (a lab, a test: the Log's measurements), each on its day. The VDOT from the bests stands
 * with the efforts it rests on, in Capacity.
 */
export function Vo2Tab({ runs, summaries, performance, today, at, measured = [] }: { runs: RunsIndex['runs']; summaries: Record<string, LoadSummary>; performance: PerformanceSettings; today: string; at?: ValuesAt; measured?: Measurement[] }) {
  const maxHr = performance.maxHr ?? autoMaxHr(Object.values(summaries));
  const restHr = performance.restHr;
  // Each run by the heart rates that applied on its day (core/settings/measurements).
  const perRun = useMemo(() => (maxHr ? hrVo2Runs(runs, summaries, restHr, maxHr, at && ((s) => { const v = at(s); return { restHr: v.restHr, maxHr: v.maxHr }; })) : []), [runs, summaries, restHr, maxHr, at]);
  if (!maxHr || !perRun.length) return <div className="card empty">{t('No run long and hard enough yet (20 minutes or more at half the heart rate reserve or more).')}</div>;
  const now = hrVo2Now(perRun, today);
  const uth = uthVo2max(restHr, maxHr);
  const runTimes = perRun.map((p) => Date.parse(p.startTime));
  const trend = perRun.map((p, i) => median(perRun.filter((q, j) => j <= i && Date.parse(q.startTime) > runTimes[i] - HR_VO2_MEDIAN_DAYS * DAY).map((q) => q.vo2max)));
  // The measured VO2max, at noon of its day, among the runs.
  const lab = measured.filter((m) => m.kind === 'vo2max' && typeof m.value === 'number' && m.day <= today).map((m) => ({ time: Date.parse(`${m.day}T12:00:00`), value: m.value as number }));
  const points = [...perRun.map((p, i) => ({ time: runTimes[i], run: p.vo2max, median: trend[i], lab: null as number | null })), ...lab.map((m) => ({ time: m.time, run: null, median: null, lab: m.value }))].sort((a, b) => a.time - b.time);
  const times = points.map((p) => p.time);
  const lastLab = lab.at(-1);
  return (
    <div className="card chart">
      <dl className="form-figures" aria-label={t('VO2max now')}>
        <div><dt>{t('VO2max from heart rate')}</dt><dd className="tnum">{now.value == null ? '–' : number(now.value, 1)}</dd></div>
        <div><dt>{t('Uth ratio')}</dt><dd className="tnum">{number(uth, 1)}</dd></div>
        {lastLab && <div><dt>{t('VO2max measured')}</dt><dd className="tnum">{number(lastLab.value, 1)}</dd></div>}
      </dl>
      <h3 className="chart-title">{t('VO2max from heart rate')}</h3>
      <TimeChart label={t('VO2max from heart rate over time')} times={times} height={240} guide={{ value: uth, label: t('Uth {value}', { value: number(uth) }) }}
        series={[
          { key: 'hr', label: t('run'), color: 'var(--series-2)', kind: 'dots', values: points.map((p) => p.run) },
          { key: 'median', label: t('{days}-day median', { days: HR_VO2_MEDIAN_DAYS }), color: 'var(--series-3)', kind: 'line', values: points.map((p) => p.median) },
          ...(lab.length ? [{ key: 'lab', label: t('measured'), color: 'var(--series-4)', kind: 'dots' as const, values: points.map((p) => p.lab) }] : []),
        ]}
        format={(v) => `${number(v, 1)} ml/kg/min`} tick={(v, _s, d) => number(v, d)} />
    </div>
  );
}
