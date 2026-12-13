import { rangeStats } from '@isostride/core/blocks';
import { pace as paceText } from '@isostride/core/format';
import type { DataFolder } from '@isostride/core/fs';
import { paceUnit, t } from '@isostride/core/i18n';
import { dayOfTime, type RunFile, type RunsIndex } from '@isostride/core/kernel';
import { anchorsOf, followsWorkout, heldOf, intensityRange, isStructured, lthrOf, matchRuns, readPlan, stepsInOrder, workoutLayout, type Held, type IntensityRange, type Step } from '@isostride/core/plan';
import { valuesOn, type SettingsFile } from '@isostride/core/settings';

/** A lap read as the step of the planned workout it ran: its name, and how it held the intensity asked, when one was. */
export interface LapStep {
  label: string;
  held: Held | null;
  /** "asked 3:50–4:00 /km, run 3:47 /km": what was asked and what was run */
  why: string | null;
}

/** The planned workout a run was done as, and its laps read as its steps when they follow them. */
export interface PlannedRun {
  name: string;
  /** the run's laps follow the workout's steps one to one */
  follows: boolean;
  steps: LapStep[];
}

const stepName = (s: Step, rep: number | null, reps: number): string =>
  s.kind === 'warmup' ? t('Warm-up') : s.kind === 'cooldown' ? t('Cool-down') : s.kind === 'recovery' ? t('Recovery') : reps > 1 ? t('Rep {n} of {reps}', { n: rep ?? 0, reps }) : t('Run');

/** A value of an intensity as it is shown: a pace in m:ss /km, a heart rate in bpm, a power in W. */
function valueText(r: Pick<IntensityRange, 'metric'>, v: number): string {
  if (r.metric === 'pace' || r.metric === 'effort') return `${paceText(1000 / v)} ${paceUnit()}`;
  return r.metric === 'hr' ? `${Math.round(v)} bpm` : `${Math.round(v)} W`;
}

function rangeText(r: IntensityRange): string {
  const unit = (v: number) => valueText(r, v);
  if (r.lo !== null && r.hi !== null) {
    const [a, b] = [unit(r.lo), unit(r.hi)];
    // One unit at the end: "3:50–4:00 /km", "152–171 bpm".
    const tail = a.slice(a.indexOf(' '));
    return `${a.slice(0, a.indexOf(' '))}–${b.slice(0, b.indexOf(' '))}${tail}`;
  }
  const pace = r.metric === 'pace' || r.metric === 'effort';
  // An open end: a pace "faster than" its slower bound is under it in s/km.
  if (r.lo !== null) return pace ? t('slower than {value}', { value: unit(r.lo) }) : t('above {value}', { value: unit(r.lo) });
  return pace ? t('faster than {value}', { value: unit(r.hi!) }) : t('below {value}', { value: unit(r.hi!) });
}

/**
 * The planned workout this run was done as, from the Log's calendar (the fourth of the four steps proposed, all
 * taken by the runner): the planned workouts of its day matched with the day's runs as the Log matches them (core/plan matchRuns, a run lapped
 * once a step first), and when its laps follow the steps, each lap named by its step and checked against the step's intensity (its
 * mean heart rate, its pace as the watch gives it, its effort pace or power) by the runner's values of that day. Null when none.
 */
export async function plannedRun(folder: DataFolder, run: RunFile, index: RunsIndex | null, settings: SettingsFile): Promise<PlannedRun | null> {
  const plan = await readPlan(folder);
  const day = dayOfTime(run.startTime);
  const planned = plan.schedule.filter((p) => p.day === day && isStructured(p.workout.sport));
  if (!planned.length) return null;
  const values = valuesOn(settings, day);
  const anchors = anchorsOf(values, { load: settings.performance.load, sex: settings.performance.sex });
  const rows = (index?.runs ?? []).filter((r) => dayOfTime(r.startTime) === day).map((r) => ({ id: r.id, day, distance: r.distance, duration: r.duration, laps: r.laps }));
  if (!rows.some((r) => r.id === run.id)) rows.push({ id: run.id, day, distance: run.distance, duration: run.duration, laps: run.laps.length });
  const matched = matchRuns(planned, rows, anchors);
  const p = planned.find((x) => matched.get(x.id)?.id === run.id);
  if (!p) return null;
  const name = p.workout.name || t('Workout');
  const follows = followsWorkout(run.laps, workoutLayout(p.workout));
  if (!follows) return { name, follows, steps: [] };
  const basis = { thresholdPace: values.thresholdPace, lthr: values.lthr ?? (values.maxHr ? lthrOf(values) : null), thresholdPower: values.thresholdPower, zones: values.zones };
  const steps = stepsInOrder(p.workout).map(({ step, rep, reps }, i): LapStep => {
    const label = stepName(step, rep, reps);
    const range = step.intensity ? intensityRange(step.intensity, basis) : null;
    const lap = run.laps[i];
    if (!range || !lap) return { label, held: null, why: null };
    const m = range.metric === 'pace' ? null : rangeStats(run, lap.start, lap.end).metrics;
    const value = range.metric === 'pace' ? (lap.distance > 0 ? (lap.duration / lap.distance) * 1000 : null)
      : range.metric === 'hr' ? m?.heartRate?.avg ?? null : range.metric === 'effort' ? m?.effortPace?.avg ?? null : m?.power?.avg ?? null;
    if (value === null || value === undefined) return { label, held: null, why: t('asked {range}', { range: rangeText(range) }) };
    return { label, held: heldOf(range, value), why: t('asked {range}, run {value}', { range: rangeText(range), value: valueText(range, value) }) };
  });
  return { name, follows, steps };
}
