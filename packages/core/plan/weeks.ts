import { copyWorkout } from './schedule';
import type { TrainingPlan } from './types';

/**
 * A plan with one of its weeks (from 0) copied over others: each of their days has the week's workouts, copies of their
 * own, in place of what it had; the week itself and weeks the plan does not have are passed over.
 */
export function copyPlanWeek(plan: TrainingPlan, from: number, to: readonly number[]): TrainingPlan {
  const weeks = [...new Set(to)].filter((w) => w !== from && w >= 0 && w < plan.weeks);
  if (!weeks.length) return plan;
  const weekOf = (day: number) => Math.floor(day / 7);
  const week = plan.days.filter((d) => weekOf(d.day) === from);
  const copies = weeks.flatMap((w) => week.map((d) => ({ day: d.day + (w - from) * 7, workouts: d.workouts.map(copyWorkout) })));
  return { ...plan, days: [...plan.days.filter((d) => !weeks.includes(weekOf(d.day))), ...copies].sort((a, b) => a.day - b.day) };
}
