import { sumOf } from './course';
import { MAX_WEEKS, addPlanned, copyWorkout, dayAfter, daysBetween, endOfApplied, movePlanned, removePlanned, updatePlanned, withPlanDay } from './schedule';
import type { Applied, PlanFile, Planned, TrainingPlan, Workout } from './types';

/**
 * A plan and what it has on the calendar, followed as one on the Plan screen (each has its own copy of the workouts):
 * the application to show, where the two differ, and the one brought to the other from today on. Apart from
 * schedule.ts, which the Log's first scripts hold.
 */

/**
 * The application a runner wants to see today, of one plan or of all still kept: the one whose weeks today falls in
 * (the latest started when two do), else the next to start, else the last to end; null when none is applied.
 */
export function nearestApplied(file: PlanFile, today: string, plan?: string): Applied | null {
  const all = file.applied.filter((a) => (plan === undefined ? file.plans.some((p) => p.id === a.plan) : a.plan === plan)).map((a) => ({ a, end: endOfApplied(file, a) }));
  const latest = [...all].sort((x, y) => y.a.start.localeCompare(x.a.start));
  return (latest.find((x) => x.a.start <= today && x.end >= today)
    ?? latest.filter((x) => x.a.start > today).pop()
    ?? [...all].sort((x, y) => y.end.localeCompare(x.end))[0])?.a ?? null;
}

/** A workout of a day of a plan beside the calendar's: in both, in the plan alone (`planned` null) or on the calendar alone (`index` null). */
export interface PlanEntry {
  /** its place among the workouts of the plan's day */
  index: number | null;
  /** the plan's workout, or the calendar's when the plan has none for it */
  workout: Workout;
  planned: Planned | null;
  /** the two are one and the same workout */
  same: boolean;
}

/**
 * A plan day by day against what an application of it has on the calendar now (each has its own copy: the plan
 * changed since, or a day moved in the Log, makes them differ), by the day's number from the plan's first Monday
 * (below 0: moved before it): of a day's workouts the equal ones are paired first, the rest in their order.
 */
export function planAgainstCalendar(file: PlanFile, plan: TrainingPlan, applied: Applied): Map<number, PlanEntry[]> {
  const left = new Map<number, Planned[]>();
  for (const p of file.schedule) if (p.applied === applied.id) { const n = daysBetween(applied.start, p.day); left.set(n, [...(left.get(n) ?? []), p]); }
  const out = new Map<number, PlanEntry[]>();
  for (const { day, workouts } of plan.days) {
    const there = left.get(day) ?? [];
    const entries = workouts.map((workout, index): PlanEntry => {
      const i = there.findIndex((p) => sumOf(p.workout) === sumOf(workout));
      return { index, workout, planned: i < 0 ? null : there.splice(i, 1)[0], same: i >= 0 };
    });
    for (const e of entries) if (!e.planned) e.planned = there.shift() ?? null;
    out.set(day, entries);
  }
  for (const [day, there] of left) if (there.length) out.set(day, [...(out.get(day) ?? []), ...there.map((planned): PlanEntry => ({ index: null, workout: planned.workout, planned, same: false }))]);
  return out;
}

/** The days from today on, in order, on which the plan and what an application of it has on the calendar differ. */
export const planChanges = (file: PlanFile, plan: TrainingPlan, applied: Applied, today: string): string[] =>
  [...planAgainstCalendar(file, plan, applied)].filter(([n, entries]) => n >= 0 && entries.some((e) => !e.same)).map(([n]) => dayAfter(applied.start, n)).filter((day) => day >= today).sort();

/**
 * The file with an application's days from today on as its plan has them now; the days gone by stay what was planned
 * then. A workout changed keeps its entry and its place on COROS (so the change can be sent), one moved is moved.
 */
export function updateApplied(file: PlanFile, appliedId: string, today: string): PlanFile {
  const applied = file.applied.find((a) => a.id === appliedId);
  const plan = file.plans.find((p) => p.id === applied?.plan);
  if (!applied || !plan) return file;
  let out = file;
  const gone: Planned[] = [];
  const added: { day: string; workout: Workout }[] = [];
  for (const [n, entries] of planAgainstCalendar(file, plan, applied)) {
    const day = dayAfter(applied.start, n);
    if (day < today) continue;
    for (const { index, workout, planned, same } of entries) {
      if (same) continue;
      if (!planned) added.push({ day, workout });
      else if (index === null) gone.push(planned);
      else out = updatePlanned(out, planned.id, { workout: { ...copyWorkout(workout), id: planned.workout.id, ...(planned.workout.coros ? { coros: planned.workout.coros } : {}) } });
    }
  }
  for (const { day, workout } of added) {
    const i = gone.findIndex((p) => sumOf(p.workout) === sumOf(workout));
    out = i < 0 ? addPlanned(out, day, workout, applied.id).file : movePlanned(out, gone.splice(i, 1)[0].id, day);
  }
  for (const p of gone) out = removePlanned(out, p.id);
  return out;
}

/** The other way: the plan with its days from today on as the calendar has them, longer when a workout was moved past its end. */
export function planFromCalendar(file: PlanFile, plan: TrainingPlan, applied: Applied, today: string): TrainingPlan {
  let out = plan;
  for (const [n, entries] of planAgainstCalendar(file, plan, applied)) {
    if (n < 0 || n >= MAX_WEEKS * 7 || dayAfter(applied.start, n) < today) continue;
    out = withPlanDay({ ...out, weeks: Math.max(out.weeks, Math.floor(n / 7) + 1) }, n, entries.flatMap((e) => (e.planned ? [e.same ? e.workout : copyWorkout(e.planned.workout)] : [])));
  }
  return out;
}
