import { estimate, expand, type Anchors, type WorkoutEstimate } from './estimate';
import { isStructured, type Applied, type PlanFile, type Planned, type TrainingPlan, type Workout } from './types';

/**
 * The calendar of the planner (the Log plus a Plan screen: the planned workouts in the Log's calendar, the
 * days gone by with the plan against what was run): a workout put on a day, moved, copied, changed and
 * removed there; a plan applied from a Monday and taken off again; the planned workouts matched with the runs
 * of their day.
 */

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const noon = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };
/** The day `n` days after `day`. */
export function dayAfter(day: string, n: number): string {
  const d = noon(day);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
/** The Monday of the week of a day. */
export const mondayOfDay = (day: string): string => dayAfter(day, -((noon(day).getDay() + 6) % 7));
/** The days from `a` to `b`, b after a. */
export const daysBetween = (a: string, b: string): number => Math.round((noon(b).getTime() - noon(a).getTime()) / 86_400_000);
/** Today, in the local time of the device. */
export const todayDay = (): string => ymd(new Date());

let counter = 0;
/** A new id: its kind, the time and a random part (unique within a folder). */
export const newId = (kind: string): string => `${kind}-${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A new workout: an easy run of 45 minutes (the model's choice), named by the runner. */
export const blankWorkout = (): Workout => ({ id: newId('w'), name: '', description: '', sport: 'run', sections: [{ kind: 'run', target: 'time', value: 2700, intensity: { metric: 'hr', zone: 2 } }] });

/** A copy of a workout of its own, under a new id, without its place on COROS (a copy is not there). */
export const copyWorkout = (w: Workout): Workout => {
  const { coros: _, ...rest } = structuredClone(w);
  return { ...rest, id: newId('w') };
};

const sorted = (s: Planned[]) => [...s].sort((a, b) => a.day.localeCompare(b.day));

/** A list with an item added, or put in place of the one of its id. */
const upsert = <T extends { id: string }>(list: T[], item: T): T[] => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]);

/** The file with a workout put on a day, a copy of its own. */
export function addPlanned(file: PlanFile, day: string, w: Workout, applied?: string): { file: PlanFile; planned: Planned } {
  const planned: Planned = { id: newId('p'), day, workout: copyWorkout(w), ...(applied ? { applied } : {}) };
  return { file: { ...file, schedule: sorted([...file.schedule, planned]) }, planned };
}

/** The file with a planned workout moved to another day (its place on COROS kept, to tell it was moved). */
export const movePlanned = (file: PlanFile, id: string, day: string): PlanFile => ({ ...file, schedule: sorted(file.schedule.map((p) => (p.id === id ? { ...p, day } : p))) });

/** The file with a planned workout copied to a day. */
export function copyPlanned(file: PlanFile, id: string, day: string): PlanFile {
  const p = file.schedule.find((x) => x.id === id);
  return p ? addPlanned(file, day, p.workout).file : file;
}

/** The file with a planned workout changed (the library's is not). */
export const updatePlanned = (file: PlanFile, id: string, patch: Partial<Omit<Planned, 'id'>>): PlanFile => ({ ...file, schedule: sorted(file.schedule.map((p) => (p.id === id ? { ...p, ...patch } : p))) });

export const removePlanned = (file: PlanFile, id: string): PlanFile => ({ ...file, schedule: file.schedule.filter((p) => p.id !== id) });

/** The planned workouts of a day, in the order they were put there. */
export const plannedOn = (file: PlanFile, day: string): Planned[] => file.schedule.filter((p) => p.day === day);

/** The file with a workout of the library added or replaced (by its id). */
export const saveWorkout = (file: PlanFile, w: Workout): PlanFile => ({ ...file, library: upsert(file.library, w) });
export const removeWorkout = (file: PlanFile, id: string): PlanFile => ({ ...file, library: file.library.filter((w) => w.id !== id) });

export const savePlan = (file: PlanFile, plan: TrainingPlan): PlanFile => ({ ...file, plans: upsert(file.plans, plan) });
export const removePlan = (file: PlanFile, id: string): PlanFile => ({ ...file, plans: file.plans.filter((p) => p.id !== id) });

/** A plan with the workouts of one of its days (a day left with none is no day of the plan). */
export function withPlanDay(plan: TrainingPlan, day: number, workouts: Workout[]): TrainingPlan {
  const days = plan.days.filter((d) => d.day !== day);
  return { ...plan, days: (workouts.length ? [...days, { day, workouts }] : days).sort((a, b) => a.day - b.day) };
}

/** A plan with a day's workout (by its place in the day) moved to another day, or copied there (a copy of its own). */
export function movePlanWorkout(plan: TrainingPlan, from: number, index: number, to: number, copy: boolean): TrainingPlan {
  const list = plan.days.find((d) => d.day === from)?.workouts ?? [];
  const w = list[index];
  if (!w || (from === to && !copy) || to < 0 || to >= plan.weeks * 7) return plan;
  const left = copy ? plan : withPlanDay(plan, from, list.filter((_, i) => i !== index));
  const there = left.days.find((d) => d.day === to)?.workouts ?? [];
  return withPlanDay(left, to, [...there, copy ? copyWorkout(w) : w]);
}

/** The most weeks a plan has. */
export const MAX_WEEKS = 52;

/** The Monday a plan starts on to end in the week of a day (a race). */
export const startForEnd = (day: string, weeks: number): string => dayAfter(mondayOfDay(day), -7 * (weeks - 1));

/**
 * The file with a plan applied from a Monday: each of its workouts on its day, a copy, marked with the
 * application; `race`, the race day it ends in the week of, kept with it (the day the forecast is for).
 */
export function applyPlan(file: PlanFile, planId: string, start: string, race?: string): { file: PlanFile; applied: Applied | null } {
  const plan = file.plans.find((p) => p.id === planId);
  if (!plan) return { file, applied: null };
  const monday = mondayOfDay(start);
  const applied: Applied = { id: newId('a'), plan: plan.id, start: monday, ...(race ? { race } : {}) };
  let out: PlanFile = { ...file, applied: [...file.applied, applied] };
  for (const d of [...plan.days].sort((a, b) => a.day - b.day)) for (const w of d.workouts) out = addPlanned(out, dayAfter(monday, d.day), w, applied.id).file;
  return { file: out, applied };
}

/** The applications of plans with a workout in the weeks from the Monday of `start`: what applying a plan there would double. */
export function appliedWithin(file: PlanFile, start: string, weeks: number): Applied[] {
  const from = mondayOfDay(start);
  const end = dayAfter(from, weeks * 7);
  const ids = new Set(file.schedule.filter((p) => p.applied && p.day >= from && p.day < end).map((p) => p.applied));
  return file.applied.filter((a) => ids.has(a.id));
}

/**
 * The file with an application of a plan taken off the calendar from a day on (the model's choice: the days
 * before stay, they are what was planned then); the application forgotten once none of its days is left.
 */
export function unapplyPlan(file: PlanFile, appliedId: string, from: string): PlanFile {
  const schedule = file.schedule.filter((p) => p.applied !== appliedId || p.day < from);
  const left = schedule.some((p) => p.applied === appliedId);
  return { ...file, schedule, applied: left ? file.applied : file.applied.filter((a) => a.id !== appliedId) };
}

/** The last day of an application: its plan's last, or, of a plan deleted, the last of its days on the calendar. */
export function endOfApplied(file: PlanFile, a: Applied): string {
  const weeks = file.plans.find((p) => p.id === a.plan)?.weeks;
  const days = file.schedule.filter((p) => p.applied === a.id).map((p) => p.day).sort();
  return weeks ? dayAfter(a.start, weeks * 7 - 1) : days[days.length - 1] ?? a.start;
}

/** The race day next of the plans applied, today or later; null without one. */
export function nextRace(file: PlanFile, today: string): string | null {
  return file.applied.map((a) => a.race).filter((r): r is string => !!r && r >= today).sort()[0] ?? null;
}

/** A run as the planner reads it: its id, its day, m and s, and how many laps it has when known. */
export interface DoneRun { id: string; day: string; distance: number; duration: number; laps?: number }

/**
 * The run each planned workout of the given ones was done with: of the runs of its day one lapped once a step of it
 * first (a watch laps a run at each step of the workout it follows; the fourth part of the proposal
 * the runner took), then the one nearest in distance, each run once (the longest planned taking the longest run); a sport
 * without steps takes none.
 */
export function matchRuns(planned: Planned[], runs: DoneRun[], anchors: Anchors): Map<string, DoneRun | null> {
  const out = new Map<string, DoneRun | null>();
  const used = new Set<string>();
  const byDay = new Map<string, Planned[]>();
  for (const p of planned) if (isStructured(p.workout.sport)) byDay.set(p.day, [...(byDay.get(p.day) ?? []), p]);
  for (const [day, ps] of byDay) {
    const left = runs.filter((r) => r.day === day);
    const est = new Map(ps.map((p) => [p.id, estimate(p.workout, anchors)]));
    for (const p of [...ps].sort((a, b) => est.get(b.id)!.metres - est.get(a.id)!.metres)) {
      const want = est.get(p.id)!.metres;
      const steps = expand(p.workout).length;
      const lapped = (x: DoneRun) => (steps > 1 && x.laps === steps ? 0 : 1);
      const r = left.filter((x) => !used.has(x.id)).sort((a, b) => lapped(a) - lapped(b) || Math.abs(a.distance - want) - Math.abs(b.distance - want))[0] ?? null;
      out.set(p.id, r);
      if (r) used.add(r.id);
    }
  }
  return out;
}

/** How a planned workout went: still to come, today, done as planned, short of it, beyond it, missed; a sport without steps gone by: past. */
export type Compliance = 'upcoming' | 'today' | 'done' | 'under' | 'over' | 'missed' | 'past';
/** Done as planned within 20 % of its distance (or of its time, without one) (the model's choice). */
export const COMPLIANCE_BAND = 0.2;

export function complianceOf(p: Planned, est: WorkoutEstimate, run: DoneRun | null, today: string): { status: Compliance; ratio: number | null } {
  if (!isStructured(p.workout.sport)) return { status: p.day > today ? 'upcoming' : p.day === today ? 'today' : 'past', ratio: null };
  if (!run) return { status: p.day > today ? 'upcoming' : p.day === today ? 'today' : 'missed', ratio: null };
  const ratio = est.metres > 0 ? run.distance / est.metres : est.seconds > 0 ? run.duration / est.seconds : null;
  if (ratio === null) return { status: 'done', ratio };
  return { status: ratio < 1 - COMPLIANCE_BAND ? 'under' : ratio > 1 + COMPLIANCE_BAND ? 'over' : 'done', ratio };
}

/** The planned totals of days: m, s, load and how many workouts. */
export function totalsOf(planned: Planned[], anchors: Anchors): WorkoutEstimate & { count: number } {
  const out = { seconds: 0, metres: 0, load: 0, open: 0, count: 0 };
  for (const p of planned) {
    const e = estimate(p.workout, anchors);
    out.seconds += e.seconds;
    out.metres += e.metres;
    out.load += e.load;
    out.open += e.open;
    out.count++;
  }
  return out;
}

/** A week of an applied plan as it went, up to today: its workouts due by now and what came of them. */
export interface WeekProgress {
  /** 1 for the plan's first week */
  week: number;
  /** its Monday */
  start: string;
  /** the workouts of a run or trail run due by today (today's once done), and of them those done as planned, short, beyond, missed */
  due: number;
  done: number;
  under: number;
  over: number;
  missed: number;
  /** the distance planned of the workouts due, and run in the runs they were done with, m */
  planned: number;
  run: number;
}

/**
 * How an application of a plan went, week by week up to this week (the model proposed showing how an applied plan
 * is carried out): the workouts due, done as planned, short, beyond and missed, and the distance planned against the
 * distance run; the runs matched over the whole calendar, as the Log matches them.
 */
export function appliedProgress(file: PlanFile, appliedId: string, runs: DoneRun[], anchors: Anchors, today: string): WeekProgress[] {
  const a = file.applied.find((x) => x.id === appliedId);
  if (!a || a.start > today) return [];
  const matched = matchRuns(file.schedule, runs, anchors);
  const weeks = new Map<number, WeekProgress>();
  const last = Math.floor(daysBetween(a.start, today) / 7);
  for (let w = 0; w <= last; w++) weeks.set(w, { week: w + 1, start: dayAfter(a.start, w * 7), due: 0, done: 0, under: 0, over: 0, missed: 0, planned: 0, run: 0 });
  for (const p of file.schedule) {
    if (p.applied !== appliedId || p.day > today || !isStructured(p.workout.sport)) continue;
    const w = weeks.get(Math.floor(daysBetween(a.start, p.day) / 7));
    if (!w) continue;
    const e = estimate(p.workout, anchors);
    const run = matched.get(p.id) ?? null;
    const { status } = complianceOf(p, e, run, today);
    if (status !== 'done' && status !== 'under' && status !== 'over' && status !== 'missed') continue;
    w.due++;
    w[status]++;
    w.planned += e.metres;
    w.run += run?.distance ?? 0;
  }
  return [...weeks.values()];
}

/** A week's load more than this over the mean of the 4 weeks before it is a jump (the model's choice: 30 %). */
export const LOAD_JUMP = 0.3;
/** The weeks before a week its load is set against. */
export const LOAD_JUMP_WEEKS = 4;

/**
 * The rise of week `i`'s load over the mean of the up to 4 weeks before it, as a share (0.45: 45 % more); null
 * when it rises by no more than LOAD_JUMP, or there is no week before with load.
 */
export function loadJump(loads: number[], i: number): number | null {
  const before = loads.slice(Math.max(0, i - LOAD_JUMP_WEEKS), i);
  if (!before.length) return null;
  const mean = before.reduce((a, x) => a + x, 0) / before.length;
  if (mean <= 0) return null;
  const rise = loads[i] / mean - 1;
  return rise > LOAD_JUMP ? rise : null;
}

/** Where the plans stand today, for the side menu: the application running today and the next workout planned. */
export interface PlanNow {
  /** the application whose weeks today falls in: its plan's name, the workouts due by today and those of them run */
  applied: { name: string; due: number; run: number } | null;
  /** the next planned workout: today's when not run yet, else the first after today */
  next: Planned | null;
}

/**
 * The plans today (the space under the plan was empty; it shows how much is done): of the application
 * whose weeks today falls in (the latest started when two do), the workouts due by today and those run (done as
 * planned, short or beyond: all but the missed), as the Plans tab counts them; and the next workout planned.
 */
export function planNow(file: PlanFile, runs: DoneRun[], anchors: Anchors, today: string): PlanNow {
  const current = file.applied.filter((a) => a.start <= today && endOfApplied(file, a) >= today).sort((a, b) => b.start.localeCompare(a.start))[0] ?? null;
  let applied: PlanNow['applied'] = null;
  if (current) {
    const weeks = appliedProgress(file, current.id, runs, anchors, today);
    const due = weeks.reduce((n, w) => n + w.due, 0);
    const missed = weeks.reduce((n, w) => n + w.missed, 0);
    applied = { name: file.plans.find((p) => p.id === current.plan)?.name ?? '', due, run: due - missed };
  }
  const matched = matchRuns(file.schedule.filter((p) => p.day === today), runs, anchors);
  const next = file.schedule.filter((p) => p.day > today || (p.day === today && !matched.get(p.id))).sort((a, b) => a.day.localeCompare(b.day))[0] ?? null;
  return { applied, next };
}
