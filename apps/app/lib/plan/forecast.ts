import { formSeed, formSeries, type FormDay } from '@/lib/load';
import { estimate, type Anchors } from './estimate';
import { dayAfter } from './schedule';
import type { Planned } from './types';

/**
 * Fitness, fatigue and form ahead as the plan has them (COROS's Training Hub shows the form to come): the
 * load of the runs done, then each planned workout from tomorrow on its day with the load it is estimated
 * at, through Banister's model of the Fitness screen (lib/load), up to the last day planned or the race day,
 * whichever is later. The averages start as those of the runs alone, as the What if of the Fitness screen does.
 */
export interface PlanForecast {
  days: FormDay[];
  /** today's state and the state the morning after the last day planned (null without a plan ahead) */
  today: FormDay | null;
  end: FormDay | null;
  /** the race day's state, its form that of its morning (null without a race day ahead) */
  race: FormDay | null;
  /** the day of the highest form from tomorrow to the race day, or to the end without one */
  peak: FormDay | null;
}

export function planForecast(
  runs: { startTime: string; load: number }[], schedule: Planned[], anchors: Anchors,
  p: { fitnessDays: number; fatigueDays: number }, today: string, race?: string | null,
): PlanForecast {
  const ahead = schedule.filter((x) => x.day > today);
  const planned = ahead.map((x) => ({ startTime: new Date(`${x.day}T12:00:00`).toISOString(), load: estimate(x.workout, anchors).load })).filter((x) => x.load > 0);
  const last = ahead.at(-1)?.day;
  if (!runs.length && !planned.length) return { days: [], today: null, end: null, race: null, peak: null };
  // The morning after the last day planned: its form takes that day's load in.
  const after = last ? dayAfter(last, 1) : today;
  const until = [after, today, race && race >= today ? race : today].sort().at(-1)!;
  const days = formSeries([...runs, ...planned], p, until, runs.length ? formSeed(runs, today) : 0);
  const todayState = days.find((d) => d.date === today) ?? null;
  const future = days.filter((d) => d.date > today);
  const end = last ? days.find((d) => d.date === after) ?? null : null;
  const raceState = race && race >= today ? days.find((d) => d.date === race) ?? null : null;
  const upTo = future.filter((d) => !raceState || d.date <= raceState.date);
  const peak = upTo.length ? upTo.reduce((a, d) => (d.form > a.form ? d : a)) : null;
  return { days, today: todayState, end, race: raceState, peak };
}
