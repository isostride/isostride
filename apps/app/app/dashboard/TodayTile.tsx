'use client';

import Link from 'next/link';
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { dateText, distanceUnit, number, paceUnit, t, toDistance } from '@isostride/core/i18n';
import { weekFigures } from '@isostride/core/dashboard';
import { duration, km, pace } from '@isostride/core/format';
import { useBoxHeight, useToday } from '@/components';
import type { IndexedRun } from '@isostride/core/kernel';
import { complianceOf, dayAfter, estimate, estimateStep, expand, isRepeat, matchRuns, mondayOfDay, plannedOn, todayDay, totalsOf, type Anchors, type DoneRun, type PlanFile, type Step, type Workout } from '@isostride/core/plan';
import { zoneColor } from '@isostride/core/settings';
import { usePlanner } from '../plan/usePlanner';
import { COMPLIANCE_WORDS, SPORT_WORDS, STEP_WORDS, dayText, estimateText, intensityText, stepsLine, targetText } from '@isostride/core/planner';

/** The days a Today tile shows, as its setting keeps them: today alone, or today and tomorrow. */
export type TodayDays = 'today' | 'tomorrow';

const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/**
 * Today (the runner wanted a widget of the day: its training and its plan): the workouts planned for today,
 * each with what it comes to, its steps and how it went against the run done with it, and today's runs no
 * plan asked for; in a tile with room, each with its steps written out and its description whole, and under them
 * the week's plan against what was run; set in the tile itself to show tomorrow's plan beside it (`days`).
 */
export function TodayTile({ runs, days, onDays }: { runs: IndexedRun[]; days: TodayDays; onDays: (d: TodayDays) => void }) {
  const planner = usePlanner();
  const today = useToday();
  const shown = days === 'tomorrow' ? [today, dayAfter(today, 1)] : [today];
  const done = useMemo<DoneRun[]>(() => runs.filter((r) => localDay(r.startTime) === today).map((r) => ({ id: r.id, day: today, distance: r.distance, duration: r.duration, laps: r.laps })), [runs, today]);
  const unit = planner.loadUnit;
  const [root, week, rest] = useWeekRoom();

  return (
    <div ref={root} className="dash-today">
      <div className="segmented dash-today-days" role="radiogroup" aria-label={t('Days shown')}>
        <button type="button" role="radio" aria-checked={days === 'today'} className={days === 'today' ? 'on' : ''} onClick={() => onDays('today')}>{t('Today')}</button>
        <button type="button" role="radio" aria-checked={days === 'tomorrow'} className={days === 'tomorrow' ? 'on' : ''} onClick={() => onDays('tomorrow')}>{t('Today and tomorrow')}</button>
      </div>
      {!planner.file || !planner.anchors ? <p className="muted small" role="status">{t('Reading your data…')}</p> : (
        <div className={`dash-today-grid days-${shown.length}`} style={{ flexGrow: Math.max(1, rest) }}>
          {shown.map((day) => {
            const planned = plannedOn(planner.file!, day);
            const isToday = day === today;
            const matched = isToday ? matchRuns(planned, done, planner.anchors!) : new Map<string, DoneRun | null>();
            const used = new Set([...matched.values()].filter(Boolean).map((r) => r!.id));
            const free = isToday ? runs.filter((r) => localDay(r.startTime) === today && !used.has(r.id)) : [];
            return (
              <section key={day} className="dash-today-day" aria-label={isToday ? t('Today') : t('Tomorrow')}>
                <h3>{isToday ? t('Today') : t('Tomorrow')} <span className="muted">· {dayText(day, { weekday: 'long', day: 'numeric', month: 'short' })}</span></h3>
                {!planned.length && !free.length && <p className="muted small">{isToday ? t('Nothing planned and no run yet.') : t('Nothing planned.')}</p>}
                <ul className="dash-today-list">
                  {planned.map((p) => {
                    const e = estimate(p.workout, planner.anchors!);
                    const run = matched.get(p.id) ?? null;
                    const c = complianceOf(p, e, run, today);
                    return (
                      <li key={p.id} className={`dash-today-item c-${c.status}`}>
                        <div className="dash-today-head">
                          <b>{p.workout.name || t('Workout')}</b>
                          <span className="chip small">{t(SPORT_WORDS[p.workout.sport])}</span>
                          <span className="spacer" />
                          <span className={`compliance c-${c.status}`}>{t(COMPLIANCE_WORDS[c.status])}{c.ratio !== null ? ` · ${Math.round(c.ratio * 100)} %` : ''}</span>
                        </div>
                        <p className="small tnum">{t('Planned')}: {estimateText(e, unit)}</p>
                        {run && <RunLine run={runs.find((r) => r.id === run.id)!} />}
                        {p.workout.sections.length > 0 && <Steps workout={p.workout} anchors={planner.anchors!} />}
                      </li>
                    );
                  })}
                  {free.map((r) => (
                    <li key={r.id} className="dash-today-item c-free">
                      <div className="dash-today-head"><b>{r.title ?? r.workoutType ?? t('Run')}</b><span className="spacer" /><span className="compliance">{t('Not planned')}</span></div>
                      <RunLine run={r} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {week > 0 && planner.file && planner.anchors && <Week file={planner.file} anchors={planner.anchors} runs={runs} shown={shown} grow={week} />}
      <Link className="row-open" href="/plan">{t('Plan →')}</Link>
    </div>
  );
}

/** The least height the steps are drawn at, and the height they ask for before the week is shown under them, px. */
const DRAWN = 52;
const DRAWN_WELL = 110;
/** The heights of a step's row and of a line of the description (.dash-today-steps li, .dash-today-note), and the gap between the parts, px. */
const STEP_ROW = 30;
const NOTE_LINE = 18;
const GAP = 8;
/** The least height the week is shown at, px. */
const WEEK_LEAST = 130;

/**
 * The room left in the tile once every workout shown has all it can say (data-want), for the week: 0 where it is too
 * little. Both are given as shares of what the tile has to spare, so neither makes its row of tiles taller.
 */
function useWeekRoom(): [RefObject<HTMLDivElement | null>, number, number] {
  const root = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ week: 0, rest: 1 });
  const shown = useRef(room);
  const read = () => {
    const el = root.current;
    const grid = el?.querySelector<HTMLElement>('.dash-today-grid');
    if (!el || !grid) return;
    const sections = [...grid.querySelectorAll<HTMLElement>('.dash-today-day')];
    // What each day could give: its workouts' boxes over what they ask for; a day without, what is under its last line.
    const spare = sections.map((d) => {
      const works = [...d.querySelectorAll<HTMLElement>('.dash-today-work')];
      if (works.length) return works.reduce((a, w) => a + w.clientHeight - Number(w.dataset.want), 0);
      const last = Math.max(...[...d.querySelectorAll('h3, p, .dash-today-item')].map((x) => x.getBoundingClientRect().bottom));
      return d.getBoundingClientRect().bottom - last;
    });
    const rows = new Set(sections.map((d) => d.offsetTop)).size;
    const weekNow = el.querySelector<HTMLElement>('.dash-today-week');
    const taken = weekNow ? weekNow.offsetHeight + parseFloat(getComputedStyle(el).rowGap) : 0;
    const all = Math.min(...spare) * rows + taken;
    const gap = parseFloat(getComputedStyle(el).rowGap);
    const week = all - gap >= WEEK_LEAST ? Math.round(all - gap) : 0;
    // What the days grow by over their least height, the rest of what there is to spare.
    const least = [...grid.querySelectorAll<HTMLElement>('.dash-today-work')].reduce((a, w) => a + w.clientHeight - WORK_LEAST, 0) / Math.max(1, sections.length / rows);
    const rest = Math.max(1, Math.round(least + taken - (week ? week + gap : 0)));
    if (Math.abs(week - shown.current.week) <= 2 && Math.abs(rest - shown.current.rest) <= 2) return;
    shown.current = { week, rest };
    setRoom(shown.current);
  };
  const latest = useRef(read);
  useLayoutEffect(() => { latest.current = read; read(); });
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => flushSync(() => latest.current()));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [root, room.week, room.rest];
}
/** The least height of a workout's steps: drawn, and said in two lines (.dash-today-work). */
const WORK_LEAST = DRAWN + GAP + 2 * NOTE_LINE;

/**
 * The week of today, Monday to Sunday: each day's kilometres planned, as a frame, and those run in it; the days
 * the tile shows marked.
 */
function Week({ file, anchors, runs, shown, grow }: { file: PlanFile; anchors: Anchors; runs: IndexedRun[]; shown: string[]; grow: number }) {
  const monday = mondayOfDay(shown[0]);
  const done = weekFigures(runs, new Date(`${shown[0]}T12:00:00`)).byDay;
  const list = done.map((v, i) => {
    const day = dayAfter(monday, i);
    return { day, ran: toDistance(v * 1000), planned: toDistance(totalsOf(plannedOn(file, day), anchors).metres) };
  });
  const most = Math.max(1, ...list.map((d) => Math.max(d.ran, d.planned)));
  const sum = (k: 'ran' | 'planned') => number(list.reduce((a, d) => a + d[k], 0), 1);
  const unit = distanceUnit();
  return (
    <section className="dash-today-week" aria-label={t('This week')} style={{ flexGrow: grow }}>
      <h3>{t('This week')} <span className="muted">· {t('{done} {unit} run, {planned} {unit} planned', { done: sum('ran'), planned: sum('planned'), unit })}</span></h3>
      <div className="dash-plan-days" role="img" aria-label={list.map((d) => `${dateText(`${d.day}T12:00:00`, { weekday: 'long' })}: ${t('{done} {unit} run, {planned} {unit} planned', { done: number(d.ran, 1), planned: number(d.planned, 1), unit })}`).join('; ')}>
        {list.map((d) => (
          <span key={d.day} className={shown.includes(d.day) ? 'shown' : ''}>
            <span className="dash-plan-bar">
              {Math.max(d.ran, d.planned) > 0 && <em className="tnum" style={{ bottom: `calc(${(Math.max(d.ran, d.planned) / most) * 100}% + 4px)` }}>{number(d.ran || d.planned, 1)}</em>}
              {d.planned > 0 && <u style={{ height: `${(d.planned / most) * 100}%` }} />}
              {d.ran > 0 && <i style={{ height: `${(d.ran / most) * 100}%` }} />}
            </span>
            <small>{dateText(`${d.day}T12:00:00`, { weekday: 'short' })}</small>
          </span>
        ))}
      </div>
    </section>
  );
}

/**
 * A workout's steps in the room its tile has: drawn by their effort; a step a row under the drawing where every
 * row fits, else in one line; then its description, as many of its lines as fit, and what is left to the drawing.
 */
function Steps({ workout, anchors }: { workout: Workout; anchors: Anchors }) {
  const [box, height] = useBoxHeight<HTMLDivElement>();
  const note = useRef<HTMLParagraphElement>(null);
  const [lines, setLines] = useState(0);
  const rows = workout.sections.flatMap((s): { step: Step; times: number; inner: boolean }[] => (isRepeat(s) ? s.steps.map((step, i) => ({ step, times: i ? 0 : s.repeat, inner: true })) : [{ step: s, times: 0, inner: false }]));
  const listed = GAP + rows.length * STEP_ROW;
  const written = height >= DRAWN + listed;
  const room = written ? Math.floor((height - DRAWN - listed - GAP) / NOTE_LINE) : 0;
  // One line of several says too little.
  const fit = room >= Math.min(lines, 2) ? Math.min(lines, room) : 0;
  // The whole description's lines at this width, however many are shown.
  useLayoutEffect(() => { setLines(note.current ? Math.round(note.current.scrollHeight / NOTE_LINE) : 0); });
  return (
    <div ref={box} className="dash-today-work" data-want={DRAWN_WELL + listed + (lines ? GAP + lines * NOTE_LINE : 0)}>
      <div className="dash-today-inner">
        <Effort workout={workout} anchors={anchors} />
        {!written ? <p className="dash-today-line muted small">{stepsLine(workout)}</p> : (
          <ol className="dash-today-steps small">
            {rows.map(({ step, times, inner }, i) => (
              <li key={i} className={inner ? 'inner' : ''}>
                <b className="tnum">{times ? `${times} × ` : ''}{targetText(step)}</b>
                <span>{t(STEP_WORDS[step.kind])}</span>
                <span className="muted tnum">{intensityText(step.intensity)}</span>
              </li>
            ))}
          </ol>
        )}
        {workout.description && <p ref={note} className={`dash-today-note muted small ${fit > 0 ? '' : 'none'}`} style={{ WebkitLineClamp: Math.max(1, fit) }}>{workout.description}</p>}
      </div>
    </div>
  );
}

/**
 * The steps drawn by their effort, as the workout's editor draws them, but to fill their box: each as wide as its
 * time, as high as its effort against the workout's hardest, its pace written on one wide enough. A workout of one
 * step has nothing to compare: kept low (steady).
 */
function Effort({ workout, anchors }: { workout: Workout; anchors: Anchors }) {
  const steps = expand(workout).map((s) => { const e = estimateStep(s, anchors); return { s, e, seconds: Math.max(e.seconds, 30) }; });
  const total = steps.reduce((a, x) => a + x.seconds, 0);
  const most = Math.max(0.1, ...steps.map((x) => x.e.share - 0.45));
  return (
    <div className={`dash-effort ${steps.length > 1 ? '' : 'steady'}`} role="img" aria-label={t('The steps by their effort, {n} steps', { n: steps.length })}>
      {steps.map(({ s, e, seconds }, i) => (
        <i key={i} style={{ flexGrow: seconds, height: `${Math.max(12, ((e.share - 0.45) / most) * 100)}%`, '--step': s.kind === 'run' ? zoneColor(Math.min(4, Math.max(0, Math.round((e.share - 0.7) / 0.08))), 5) : 'var(--muted)' } as CSSProperties}>
          {seconds / total >= 0.3 && !e.open && <span className="tnum">~{pace(1000 / e.pace)} {paceUnit()}</span>}
        </i>
      ))}
    </div>
  );
}

/** A run done: its distance, time and pace, the way to it. */
function RunLine({ run }: { run: IndexedRun }) {
  return (
    <Link className="dash-today-run small tnum" href={`/run?id=${run.id}`}>
      {t('Run')}: {km(run.distance)} {distanceUnit()} · {duration(run.duration)} · {pace(run.avgSpeed)} {paceUnit()} →
    </Link>
  );
}
