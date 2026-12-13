'use client';

import { useMemo, useState } from 'react';
import { number, paceUnit, signOf, t, toPace } from '@isostride/core/i18n';
import type { RunsIndex } from '@isostride/core/kernel';
import { pace as fmtPace } from '@isostride/core/format';
import { HR_SPEED_DAYS, HR_SPEED_RUNS, hrSpeedSeries, lthrOf } from '@isostride/core/plan';
import type { ValuesAt } from '@isostride/core/settings';
import { TimeChart } from './TimeChart';

/** The heart rate the pace is read at unless the runner gives one: the aerobic threshold's when measured, else 85 % of the threshold heart rate to 5 bpm (the model's choice). */
const defaultHr = (v: { aerobicHr: number | null; lthr: number | null; maxHr: number | null }) => v.aerobicHr ?? Math.round((lthrOf(v) * 0.85) / 5) * 5;

/**
 * The runner's pace at a heart rate over time (suggested by the model as a good measure of aerobic progress: the
 * pace at, say, 150 bpm month by month): at the end of each month, the planner's calibration of their runs of
 * the 90 days before (a line of speed on heart rate) read at the heart rate given; a faster pace at the same heart
 * rate is aerobic progress.
 */
export function PaceAtHrTab({ runs, today, at }: { runs: RunsIndex['runs']; today: string; at: ValuesAt }) {
  const now = at(`${today}T12:00:00`);
  const [hr, setHr] = useState(() => defaultHr(now));
  const points = useMemo(() => hrSpeedSeries(runs, hr, (day) => lthrOf(at(`${day}T12:00:00`)), today), [runs, hr, at, today]);
  const last = points.at(-1);
  const before = last ? [...points].reverse().find((p) => Date.parse(p.day) <= Date.parse(last.day) - HR_SPEED_DAYS * 86_400_000) : undefined;
  const input = <label className="small">{t('At')} <input type="number" min={80} max={220} step={1} style={{ width: 72 }} value={hr} aria-label={t('The heart rate the pace is read at, bpm')} onChange={(e) => { const v = Math.round(Number(e.target.value)); if (v >= 80 && v <= 220) setHr(v); }} /> bpm</label>;
  if (!points.length) {
    return <div className="card empty">{input} <p>{t('Not enough runs with a heart rate yet: the pace at a heart rate needs {n} runs within {days} days, their heart rates spread over 10 bpm.', { n: HR_SPEED_RUNS, days: HR_SPEED_DAYS })}</p></div>;
  }
  const change = last && before ? toPace(1000 / last.speed) - toPace(1000 / before.speed) : null;
  return (
    <div className="card chart">
      <dl className="form-figures" aria-label={t('Pace at a heart rate now')}>
        <div><dt>{t('Pace at {hr} bpm', { hr })}</dt><dd className="tnum">{fmtPace(last!.speed)} {paceUnit()}</dd>
          <dd className="muted sub">{change !== null ? t('{change} s{unit} vs {days} days before', { change: `${signOf(change, 0)}${number(Math.abs(Math.round(change)))}`, unit: paceUnit(), days: HR_SPEED_DAYS }) : ''}</dd></div>
        <div><dt>{t('Runs it rests on')}</dt><dd className="tnum">{number(last!.runs)}</dd><dd className="muted sub">{t('of the {days} days before', { days: HR_SPEED_DAYS })}</dd></div>
        <div><dt>{t('Heart rate')}</dt><dd>{input}</dd></div>
      </dl>
      <p className="chart-note">{t('At the end of each month, a line through the mean heart rate and pace of each run of the {days} days before, read at the heart rate given: the faster, the fitter aerobically. The planner estimates heart-rate steps by the same line.', { days: HR_SPEED_DAYS })}</p>
      <h3 className="chart-title">{t('Pace at {hr} bpm', { hr })}</h3>
      <TimeChart label={t('Pace at a heart rate over time')} times={points.map((p) => Date.parse(`${p.day}T12:00:00`))} invert height={240}
        series={[{ key: 'pace', label: t('pace at {hr} bpm', { hr }), color: 'var(--series-1)', kind: 'line', values: points.map((p) => 1000 / p.speed), marks: points.map(() => true) }]}
        format={(v) => `${fmtPace(1000 / v)} ${paceUnit()}`} tick={(v) => fmtPace(1000 / v)} />
    </div>
  );
}
