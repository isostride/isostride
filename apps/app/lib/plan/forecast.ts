import { formSeed, formSeries, type FormDay } from '@/lib/load';
import { estimate, type Anchors } from './estimate';
import type { Planned } from './types';

/**
 * Fitness, fatigue and form ahead as the plan has them (COROS's Training Hub shows the form to come): the
 * load of the runs done, then each planned workout from tomorrow on its day with the load it is estimated
 * at, through Banister's model of the Fitness screen (lib/load), up to the last day planned. The averages
 * start as those of the runs alone, as the What if of the Fitness screen does.
 */
export interface PlanForecast {
  days: FormDay[];
  /** today's state and the state the morning after the last day planned (null without a plan ahead) */
  today: FormDay | null;
  end: FormDay | null;
  /** the day of the highest form from tomorrow to the end */
  peak: FormDay | null;
}

export function planForecast(
  runs: { startTime: string; load: number }[], schedule: Planned[], anchors: Anchors,
  p: { fitnessDays: number; fatigueDays: number }, today: string,
): PlanForecast {
  const ahead = schedule.filter((x) => x.day > today);
  const planned = ahead.map((x) => ({ startTime: new Date(`${x.day}T12:00:00`).toISOString(), load: estimate(x.workout, anchors).load })).filter((x) => x.load > 0);
  const last = ahead.at(-1)?.day;
  if (!runs.length && !planned.length) return { days: [], today: null, end: null, peak: null };
  // The morning after the last day planned: its form takes that day's load in.
  const until = last ? new Date(new Date(`${last}T12:00:00`).getTime() + 86_400_000) : null;
  const untilDay = until ? `${until.getFullYear()}-${String(until.getMonth() + 1).padStart(2, '0')}-${String(until.getDate()).padStart(2, '0')}` : today;
  const days = formSeries([...runs, ...planned], p, untilDay > today ? untilDay : today, runs.length ? formSeed(runs, today) : 0);
  const todayState = days.find((d) => d.date === today) ?? null;
  const future = days.filter((d) => d.date > today);
  const end = last ? future.at(-1) ?? null : null;
  const peak = future.length ? future.reduce((a, d) => (d.form > a.form ? d : a)) : null;
  return { days, today: todayState, end, peak };
}
