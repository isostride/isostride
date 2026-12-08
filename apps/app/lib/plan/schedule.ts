import { estimate, type Anchors, type WorkoutEstimate } from './estimate';
import { isStructured, type Applied, type PlanFile, type Planned, type TrainingPlan, type Workout } from './types';

/**
 * The calendar of the planner (the runner's "Log + ekran Plan": the planned workouts in the Log's calendar, the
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

/** The Monday a plan starts on to end in the week of a day (a race). */
export const startForEnd = (day: string, weeks: number): string => dayAfter(mondayOfDay(day), -7 * (weeks - 1));

/** The file with a plan applied from a Monday: each of its workouts on its day, a copy, marked with the application. */
export function applyPlan(file: PlanFile, planId: string, start: string): { file: PlanFile; applied: Applied | null } {
  const plan = file.plans.find((p) => p.id === planId);
  if (!plan) return { file, applied: null };
  const monday = mondayOfDay(start);
  const applied: Applied = { id: newId('a'), plan: plan.id, start: monday };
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

/** A run as the planner reads it: its id, its day, m and s. */
export interface DoneRun { id: string; day: string; distance: number; duration: number }

/**
 * The run each planned workout of the given ones was done with: of the runs of its day the one nearest in
 * distance, each run once (the longest planned taking the longest run); a sport without steps takes none.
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
      const r = left.filter((x) => !used.has(x.id)).sort((a, b) => Math.abs(a.distance - want) - Math.abs(b.distance - want))[0] ?? null;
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
