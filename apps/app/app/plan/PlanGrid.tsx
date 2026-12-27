'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { notify } from '@/components';
import { distanceUnit, msg, number, t, toDistance } from '@isostride/core/i18n';
import { duration } from '@isostride/core/format';
import {
  LOAD_JUMP_WEEKS, complianceOf, dayAfter, estimate, loadJump, matchRuns, movePlanWorkout, planAgainstCalendar,
  type Anchors, type Applied, type DoneRun, type Phase, type PlanEntry, type PlanFile, type TrainingPlan,
} from '@isostride/core/plan';
import { COMPLIANCE_MARKS, COMPLIANCE_WORDS, DAY_SHORT, PHASE_WORDS, dayText, estimateText, loadUnit } from '@isostride/core/planner';

/** The type of a plan's workout dragged over its grid: moved, or copied with Alt (⌥) held, as in the Log's calendar. */
// i18n-ignore
const CELL_TYPE = 'application/x-isostride-plan-cell';
export const DAYS = [msg('Mon'), msg('Tue'), msg('Wed'), msg('Thu'), msg('Fri'), msg('Sat'), msg('Sun')];
/** Kept free under this week when it is looked for on the screen, px: a phone's bar of screens. */
const UNDER = 72;
const km = (m: number) => number(toDistance(m), 1);

/** The phase a week of a plan is in, by its phases' weeks; null past them. */
export function phaseOfWeek(plan: TrainingPlan, week: number): Phase | null {
  let at = 0;
  for (const p of plan.phases) { at += p.weeks; if (week < at) return p.phase; }
  return null;
}

/**
 * A plan's weeks, a row each with its days and totals. Applied to the calendar, the plan and what was done are one
 * (the runner wanted the plan and its carrying out together): each day has its date and opens its plan, this week and
 * today stand out, a workout gone by carries its mark and what was run of it, and a week begun its distance run of the
 * planned; what the plan and the calendar do not share is drawn dashed. On a phone the weeks gone by are folded.
 */
export function PlanGrid({ plan, onChange, file, applied, anchors, runs, today, onCell, onCopyWeek, onDay }: {
  plan: TrainingPlan;
  /** the plan changed, by what makes the new one of the one there is */
  onChange: (change: (plan: TrainingPlan) => TrainingPlan) => void;
  file: PlanFile;
  /** the application its days are dated by; null when it is on no calendar */
  applied: Applied | null;
  anchors: Anchors;
  runs: DoneRun[];
  today: string;
  /** a workout of the plan opened, or a new one (null) */
  onCell: (cell: { day: number; index: number | null }) => void;
  /** a week, from 0, to copy to others */
  onCopyWeek: (week: number) => void;
  /** a day of the calendar opened */
  onDay: (day: string) => void;
}) {
  /** the day a workout is dragged over */
  const [over, setOver] = useState<number | null>(null);
  /** the weeks gone by unfolded on a phone */
  const [unfolded, setUnfolded] = useState<ReadonlySet<number>>(new Set());
  // Opened at this week (the runner asked for it, as the Log's calendar does): in the middle of the screen, unless it
  // is on it already. Once for each plan opened.
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const week = grid.current?.querySelector('.plan-grid-row.current');
      const at = week?.getBoundingClientRect();
      if (at && (at.top < 0 || at.bottom > innerHeight - UNDER)) week!.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const unit = loadUnit(anchors);
  const entries = useMemo(() => (applied ? planAgainstCalendar(file, plan, applied)
    : new Map(plan.days.map((d) => [d.day, d.workouts.map((workout, index): PlanEntry => ({ index, workout, planned: null, same: false }))]))), [file, plan, applied]);
  const matched = useMemo(() => (applied ? matchRuns(file.schedule, runs, anchors) : null), [file.schedule, runs, anchors, applied]);
  const dateOf = (day: number) => (applied ? dayAfter(applied.start, day) : null);
  /** What a week comes to: of the days gone by as the calendar had them, of those to come as the plan has them. */
  const sums = useMemo(() => Array.from({ length: plan.weeks }, (_, w) => {
    const sum = { s: 0, m: 0, l: 0, n: 0 };
    for (let day = w * 7; day < w * 7 + 7; day++) {
      const gone = !!applied && dayAfter(applied.start, day) < today;
      for (const e of entries.get(day) ?? []) {
        const x = gone ? e.planned?.workout : e.index === null ? null : e.workout;
        if (!x) continue;
        const v = estimate(x, anchors);
        sum.s += v.seconds; sum.m += v.metres; sum.l += v.load; sum.n++;
      }
    }
    return sum;
  }), [plan.weeks, applied, entries, anchors, today]);
  const loads = sums.map((x) => x.l);

  const drop = (e: React.DragEvent, day: number) => {
    const v = e.dataTransfer.getData(CELL_TYPE);
    setOver(null);
    if (!v) return;
    e.preventDefault();
    const [from, index] = v.split(':').map(Number);
    const copy = e.altKey;
    const next = movePlanWorkout(plan, from, index, day, copy);
    if (next === plan) return;
    onChange(() => next);
    const what = { name: plan.days.find((d) => d.day === from)?.workouts[index]?.name || t('Workout'), day: t('week {w}, {day}', { w: Math.floor(day / 7) + 1, day: t(DAYS[day % 7]) }) };
    // Taken back with Undo in the notice, while the same plan is open.
    notify({ text: copy ? t('{name} copied to {day}.', what) : t('{name} moved to {day}.', what), undo: () => onChange((x) => (x.id === plan.id ? plan : x)) });
  };

  const chip = (e: PlanEntry, day: number) => {
    const date = dateOf(day);
    const run = (e.planned && matched?.get(e.planned.id)) || null;
    const est = estimate(e.planned && date! < today ? e.planned.workout : e.workout, anchors);
    const status = e.planned ? complianceOf(e.planned, estimate(e.planned.workout, anchors), run, today).status : null;
    // What waits to be put on the calendar, or is on it alone; a day gone by keeps what it was.
    const differs = !!date && !e.same && date >= today;
    const name = e.workout.name || t('Workout');
    const where = { name, week: Math.floor(day / 7) + 1, w: Math.floor(day / 7) + 1, day: t(DAYS[day % 7]) };
    const said = [
      ...(status && status !== 'upcoming' && status !== 'today' ? [t(COMPLIANCE_WORDS[status])] : []),
      ...(e.index === null ? [t('on the calendar only')] : differs ? [t('not on the calendar yet')] : []),
    ];
    return (
      <button key={e.index === null ? e.planned!.id : e.workout.id} type="button" className={`plan-chip${status ? ` c-${status}` : ''}${differs ? ' differs' : ''}`} draggable={e.index !== null}
        onClick={() => (e.index === null ? onDay(date!) : onCell({ day, index: e.index }))}
        title={[name, ...said, e.workout.description].filter(Boolean).join(' · ')}
        aria-label={[t('{name}, week {w}, {day}', where), ...said].join(', ')}
        onDragStart={e.index === null ? undefined : (ev) => { ev.dataTransfer.setData(CELL_TYPE, `${day}:${e.index}`); ev.dataTransfer.effectAllowed = 'copyMove'; }}>
        <span className="plan-chip-name">{status && COMPLIANCE_MARKS[status] && <span className="plan-mark" aria-hidden="true">{COMPLIANCE_MARKS[status]} </span>}{name}</span>
        <span className="muted tnum">{run && est.metres > 0 ? t('{run} of {planned} {unit}', { run: km(run.distance), planned: km(est.metres), unit: distanceUnit() }) : estimateText(est)}</span>
      </button>
    );
  };

  return (
    <div ref={grid} className="plan-grid" role="table" aria-label={t('The plan’s weeks')}>
      <div className="plan-grid-row plan-grid-head" role="row">
        <span role="columnheader">{t('Week')}</span>
        {DAYS.map((d) => <span key={d} role="columnheader">{t(d)}</span>)}
        <span role="columnheader">{t('Total')}</span>
      </div>
      {Array.from({ length: plan.weeks }, (_, w) => {
        const phase = phaseOfWeek(plan, w);
        const sum = sums[w];
        const rise = loadJump(loads, w);
        const [start, end] = [dateOf(w * 7), dateOf(w * 7 + 6)];
        const gone = !!end && end < today;
        const current = !!start && start <= today && !gone;
        // All the week's runs, as the Log's week counts them.
        const run = gone || current ? runs.reduce((a, r) => (r.day >= start! && r.day <= end! ? a + r.distance : a), 0) : null;
        return (
          <div key={w} className={`plan-grid-row${current ? ' current' : ''}${gone ? ' gone' : ''}${unfolded.has(w) ? ' unfolded' : ''}`} role="row" data-week={start ?? undefined}>
            <span className="plan-week" role="rowheader">
              <b>{t('W{week}', { week: w + 1 })}</b>
              {current && <span className="cal-this-week">{t('This week')}</span>}
              {phase && <span className={`phase-chip ph-${phase}`}>{t(PHASE_WORDS[phase])}</span>}
              {gone && <button type="button" className="link-button small plan-week-fold" aria-expanded={unfolded.has(w)} onClick={() => setUnfolded((s) => { const n = new Set(s); if (!n.delete(w)) n.add(w); return n; })}>{unfolded.has(w) ? t('Hide its days') : t('Show its days')}</button>}
              {plan.weeks > 1 && plan.days.some((d) => Math.floor(d.day / 7) === w) && <button type="button" className="link-button small plan-week-copy" aria-label={t('Copy… week {w}', { w: w + 1 })} onClick={() => onCopyWeek(w)}>{t('Copy…')}</button>}
            </span>
            {Array.from({ length: 7 }, (_, d) => {
              const day = w * 7 + d;
              const date = dateOf(day);
              const there = entries.get(day) ?? [];
              return (
                <div key={d} className={`plan-grid-day${over === day ? ' drop' : ''}${date === today ? ' today' : ''}`} role="cell" data-day={t(DAYS[d])}
                  onDragOver={(e) => { if (e.dataTransfer.types.includes(CELL_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = e.altKey ? 'copy' : 'move'; setOver(day); } }}
                  onDragLeave={() => setOver((o) => (o === day ? null : o))}
                  onDrop={(e) => drop(e, day)}>
                  <span className="plan-day-head">
                    {date && (date >= today || there.some((e) => e.planned)
                      ? <button type="button" className="plan-date tnum" aria-label={t('Plan of {day}', { day: dayText(date, DAY_SHORT) })} title={t('The day on the calendar')} onClick={() => onDay(date)}>{dayText(date, DAY_SHORT)}</button>
                      : <span className="plan-date tnum">{dayText(date, DAY_SHORT)}</span>)}
                    <button type="button" className="plan-grid-add" aria-label={t('Add to week {w}, {day}', { w: w + 1, day: t(DAYS[d]) })} onClick={() => onCell({ day, index: null })}>+</button>
                  </span>
                  {date && date === applied?.race && <span className="race-chip">{t('Race day')}</span>}
                  {there.map((e) => chip(e, day))}
                </div>
              );
            })}
            <span className="plan-week-total tnum" role="cell">
              {run !== null && sum.n > 0 ? <b>{t('{run} of {planned} {unit}', { run: km(run), planned: km(sum.m), unit: distanceUnit() })}</b> : sum.n > 0 && <b>{km(sum.m)} {distanceUnit()}</b>}
              {sum.n > 0 ? <><span className="muted">{duration(sum.s)}</span><span className="muted">{Math.round(sum.l)} {unit}</span></> : <span className="muted small">{t('rest')}</span>}
              {rise !== null && <span className="load-jump small" title={t('The load jumps {n} % over the mean of the {weeks} weeks before.', { n: Math.round(rise * 100), weeks: LOAD_JUMP_WEEKS })}>{t('Load +{n} %', { n: Math.round(rise * 100) })}</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
