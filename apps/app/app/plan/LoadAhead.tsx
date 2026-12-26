'use client';

import { useMemo, useState } from 'react';
import { useToday, useWidth } from '@/components';
import { distanceUnit, number, t, toDistance } from '@isostride/core/i18n';
import { LOAD_JUMP_WEEKS, dayAfter, daysBetween, loadJump, mondayOfDay, nextRace, totalsOf, type Anchors, type PlanFile } from '@isostride/core/plan';
import { dayOfTime, type RunsIndex } from '@isostride/core/kernel';
import { planForecast } from '@isostride/core/planner';
import { DAY_SHORT, dayText, estimateText, loadUnit } from '@isostride/core/planner';

/** The weeks shown each side of this one (the model's choice: 8 back, 8 ahead). */
const WEEKS_EACH_SIDE = 8;

/**
 * The load of the weeks gone by, run, and of the weeks ahead, planned (COROS's Training Hub shows the load to
 * come): a bar a week, this week's run and planned side by side, the unit of the load model of Settings.
 */
export function LoadAhead({ file, anchors, index, form }: { file: PlanFile; anchors: Anchors; index: RunsIndex | null; form: { fitnessDays: number; fatigueDays: number } | null }) {
  const [box, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const unit = loadUnit(anchors);
  const today = useToday();
  const weeks = useMemo(() => {
    const now = mondayOfDay(today);
    return Array.from({ length: WEEKS_EACH_SIDE * 2 + 1 }, (_, i) => {
      const start = dayAfter(now, (i - WEEKS_EACH_SIDE) * 7);
      const end = dayAfter(start, 6);
      const runs = (index?.runs ?? []).filter((r) => { const d = dayOfTime(r.startTime); return d >= start && d <= end; });
      const planned = totalsOf(file.schedule.filter((p) => p.day >= start && p.day <= end), anchors);
      return { start, done: runs.reduce((a, r) => a + (r.load ?? 0), 0), doneKm: runs.reduce((a, r) => a + r.distance, 0), planned, current: start === now };
    });
  }, [file, anchors, index, today]);
  // A week to come whose load jumps over the 4 before: a week gone by at its runs' load, this week and those after at the planned, or the run when more.
  const jumps = useMemo(() => {
    const loads = weeks.map((w, i) => (i < WEEKS_EACH_SIDE ? w.done : Math.max(w.done, w.planned.load)));
    return weeks.map((w, i) => (i >= WEEKS_EACH_SIDE && w.planned.load > 0 ? loadJump(loads, i) : null));
  }, [weeks]);
  const race = nextRace(file, today);
  // Fitness and form ahead as the plan has them (Banister's model of the Fitness screen).
  const forecast = useMemo(() => (form ? planForecast((index?.runs ?? []).filter((r) => typeof r.load === 'number').map((r) => ({ startTime: r.startTime, load: r.load as number })), file.schedule, anchors, form, today, race) : null), [file, anchors, index, form, race, today]);
  const max = Math.max(1, ...weeks.flatMap((w) => [w.done, w.planned.load]));
  const H = 88;
  const bw = width / weeks.length;
  const label = (d: string) => dayText(d, DAY_SHORT);
  const now = weeks[WEEKS_EACH_SIDE];
  return (
    <section className="card load-ahead" aria-label={t('Load, run and planned')}>
      <div className="load-ahead-figures">
        <div><span className="muted small">{t('This week, planned')}</span><b className="tnum">{Math.round(now.planned.load)} {unit}</b><span className="muted small tnum">{estimateText(now.planned)}</span></div>
        <div><span className="muted small">{t('This week, run')}</span><b className="tnum">{Math.round(now.done)} {unit}</b><span className="muted small tnum">{number(toDistance(now.doneKm), 1)} {distanceUnit()}</span></div>
        <div><span className="muted small">{t('Next 4 weeks, planned')}</span><b className="tnum">{Math.round(weeks.slice(WEEKS_EACH_SIDE + 1, WEEKS_EACH_SIDE + 5).reduce((a, w) => a + w.planned.load, 0))} {unit}</b></div>
        {(() => {
          // The race day's form when a plan was applied to end in its week, else the morning after the last day planned.
          const at = forecast?.race ?? forecast?.end;
          if (!forecast?.today || !at) return null;
          return (
            <div><span className="muted small">{forecast.race ? t('Form on race day') : t('Form after the last day planned')}</span><b className="tnum">{signed(at.form)}</b>
              <span className="muted small tnum">{t('{day} · fitness {fitness} (today {today}), fatigue {fatigue}', { day: label(at.date), fitness: Math.round(at.fitness), today: Math.round(forecast.today.fitness), fatigue: Math.round(at.fatigue) })}
                {forecast.peak && forecast.peak.date !== at.date ? ` · ${t('highest {form} on {day}', { form: signed(forecast.peak.form), day: label(forecast.peak.date) })}` : ''}</span>
            </div>
          );
        })()}
        {jumps.some((j) => j !== null) && (() => {
          const i = jumps.findIndex((j) => j !== null);
          return <div className="load-jump-figure"><span className="muted small">{t('Load jump')}</span><b className="tnum">+{Math.round(jumps[i]! * 100)} %</b><span className="muted small">{t('the week of {day} over the mean of the {weeks} weeks before', { day: label(weeks[i].start), weeks: LOAD_JUMP_WEEKS })}</span></div>;
        })()}
      </div>
      <div ref={box} className="load-ahead-chart">
        <svg width={width} height={H + 18} role="img" aria-label={t('Load per week: run before this week, planned from it')} onMouseLeave={() => setHover(null)}>
          <line x1={0} x2={width} y1={H} y2={H} stroke="var(--axis)" />
          {weeks.map((w, i) => {
            const x = i * bw;
            const half = Math.min(14, bw * 0.32);
            const hDone = (w.done / max) * (H - 14);
            const hPlan = (w.planned.load / max) * (H - 14);
            return (
              <g key={w.start} onMouseEnter={() => setHover(i)}>
                <rect x={x} y={0} width={bw} height={H} fill={w.current ? 'color-mix(in srgb, var(--accent) 7%, transparent)' : 'transparent'} />
                {w.done > 0 && <rect x={x + bw / 2 - half - 1} y={H - hDone} width={half} height={hDone} rx="2" fill="var(--series-1)" opacity={hover === null || hover === i ? 1 : 0.5} />}
                {w.planned.load > 0 && <rect x={x + bw / 2 + 1} y={H - hPlan} width={half} height={hPlan} rx="2" fill={jumps[i] !== null ? 'color-mix(in srgb, var(--warn) 22%, transparent)' : 'none'} stroke={jumps[i] !== null ? 'var(--warn)' : 'var(--accent)'} strokeDasharray="3 2" opacity={hover === null || hover === i ? 1 : 0.5} />}
                {(i % 2 === 0 || width > 720) && <text x={x + bw / 2} y={H + 13} fontSize="9.5" textAnchor="middle" fill="var(--muted)">{label(w.start)}</text>}
              </g>
            );
          })}
          {hover !== null && <text x={Math.min(width - 90, Math.max(90, hover * bw + bw / 2))} y={11} fontSize="11" fontWeight="600" textAnchor="middle" fill="var(--text)" stroke="var(--surface)" strokeWidth="3" paintOrder="stroke">
            {label(weeks[hover].start)} · {t('run {done}, planned {planned}', { done: Math.round(weeks[hover].done), planned: Math.round(weeks[hover].planned.load) })} {unit}{jumps[hover] !== null ? ` · +${Math.round(jumps[hover]! * 100)} %` : ''}
          </text>}
        </svg>
        {forecast && forecast.days.length > 0 && <FormAhead days={forecast.days} start={weeks[0].start} weeks={weeks.length} width={width} race={forecast.race?.date ?? null} />}
        <span className="muted small"><span className="legend-swatch run" /> {t('run')} <span className="legend-swatch planned" /> {t('planned')}{forecast?.days.length ? <> <span className="legend-swatch fitness" /> {t('fitness')} <span className="legend-swatch fatigue" /> {t('fatigue')} <span className="legend-swatch form" /> {t('form')}</> : null}</span>
      </div>
    </section>
  );
}

const signed = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v)}`;

/**
 * Fitness and form day by day under the bars of the weeks, on their days: as run up to today, as planned after
 * it (dashed), with form's zero line and today marked.
 */
function FormAhead({ days, start, weeks, width, race }: { days: { date: string; fitness: number; fatigue: number; form: number }[]; start: string; weeks: number; width: number; /** the race day, marked */ race: string | null }) {
  const H = 64;
  const shown = days.filter((d) => d.date >= start && daysBetween(start, d.date) < weeks * 7);
  const today = useToday();
  if (shown.length < 2) return null;
  const lo = Math.min(0, ...shown.map((d) => d.form));
  const hi = Math.max(1, ...shown.flatMap((d) => [d.fitness, d.fatigue, d.form]));
  const x = (day: string) => ((daysBetween(start, day) + 0.5) / (weeks * 7)) * width;
  const y = (v: number) => H - 4 - ((v - lo) / (hi - lo)) * (H - 8);
  const path = (ds: typeof shown, v: (d: (typeof shown)[number]) => number) => ds.map((d, i) => `${i ? 'L' : 'M'}${x(d.date).toFixed(1)},${y(v(d)).toFixed(1)}`).join('');
  const past = shown.filter((d) => d.date <= today);
  const ahead = shown.filter((d) => d.date >= today);
  return (
    <svg width={width} height={H} role="img" aria-label={t('Fitness, fatigue and form: as run up to today, as planned after it')}>
      <line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke="var(--axis)" />
      {shown.some((d) => d.date === today) && <line x1={x(today)} x2={x(today)} y1={0} y2={H} stroke="var(--line-strong)" strokeDasharray="2 2" />}
      {race && shown.some((d) => d.date === race) && <g><line x1={x(race)} x2={x(race)} y1={0} y2={H} stroke="var(--warn)" strokeWidth="1.4" /><text x={x(race) - 4} y={10} fontSize="9.5" textAnchor="end" fill="var(--warn)">{t('Race day')}</text></g>}
      <path d={path(past, (d) => d.fitness)} fill="none" stroke="var(--series-2)" strokeWidth="1.6" />
      <path d={path(ahead, (d) => d.fitness)} fill="none" stroke="var(--series-2)" strokeWidth="1.6" strokeDasharray="4 3" />
      <path d={path(past, (d) => d.fatigue)} fill="none" stroke="var(--series-3)" strokeWidth="1.2" />
      <path d={path(ahead, (d) => d.fatigue)} fill="none" stroke="var(--series-3)" strokeWidth="1.2" strokeDasharray="4 3" />
      <path d={path(past, (d) => d.form)} fill="none" stroke="var(--accent)" strokeWidth="1.6" />
      <path d={path(ahead, (d) => d.form)} fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeDasharray="4 3" />
    </svg>
  );
}
