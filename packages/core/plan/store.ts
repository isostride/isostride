import { PATHS, alone, readJson, writeJson, type DataFolder } from '@isostride/core/fs';
import { rebaseList } from '@isostride/core/kernel';
import { INTENSITY_METRICS, PHASES, SPORTS, STEP_KINDS, TARGET_TYPES, EMPTY_PLAN, type Applied, type CorosRef, type Intensity, type PlanFile, type Planned, type Section, type Step, type TrainingPlan, type Workout } from './types';

/**
 * user/plan.json read and written: what does not read as the planner's is left out (a workout without a name
 * of its own keeps one; a step of an unknown kind is dropped), so a file changed by hand or by a later app
 * does not break the screens.
 */

type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max = 4000): string => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const pair = (v: unknown): [number, number] | undefined => (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? [v[0], v[1]] : undefined);
const oneOf = <T extends string>(all: readonly T[], v: unknown): T | undefined => (all.includes(v as T) ? (v as T) : undefined);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function parseIntensity(v: unknown): Intensity | undefined {
  if (!obj(v)) return undefined;
  const metric = oneOf(INTENSITY_METRICS, v.metric);
  if (!metric) return undefined;
  const zone = num(v.zone);
  const percent = pair(v.percent);
  const range = pair(v.range);
  if (zone !== undefined) return { metric, zone };
  if (percent) return { metric, percent };
  if (range) return { metric, range };
  return undefined;
}

function parseStep(v: unknown): Step | null {
  if (!obj(v)) return null;
  const kind = oneOf(STEP_KINDS, v.kind);
  const target = oneOf(TARGET_TYPES, v.target);
  if (!kind || !target) return null;
  const step: Step = { kind, target };
  const value = num(v.value);
  if (target !== 'open' && value !== undefined && value > 0) step.value = value;
  const intensity = parseIntensity(v.intensity);
  if (intensity) step.intensity = intensity;
  return step;
}

function parseSection(v: unknown): Section | null {
  if (obj(v) && 'repeat' in v) {
    const steps = Array.isArray(v.steps) ? v.steps.map(parseStep).filter((s): s is Step => !!s) : [];
    return { repeat: Math.max(1, Math.round(num(v.repeat) ?? 1)), steps };
  }
  return parseStep(v);
}

function parseCoros(v: unknown): CorosRef | undefined {
  if (!obj(v) || typeof v.sum !== 'string') return undefined;
  const out: CorosRef = { sum: v.sum };
  for (const k of ['workoutId', 'date', 'idInPlan', 'planId'] as const) if (typeof v[k] === 'string') out[k] = v[k] as string;
  for (const k of ['seconds', 'metres', 'load'] as const) if (num(v[k]) !== undefined) out[k] = v[k] as number;
  return out;
}

export function parseWorkout(v: unknown): Workout | null {
  if (!obj(v) || typeof v.id !== 'string') return null;
  const sport = oneOf(SPORTS, v.sport) ?? 'run';
  const w: Workout = {
    id: v.id,
    name: str(v.name, 100),
    description: str(v.description),
    sport,
    sections: Array.isArray(v.sections) ? v.sections.map(parseSection).filter((s): s is Section => !!s) : [],
  };
  const minutes = num(v.minutes);
  if (minutes !== undefined && minutes > 0) w.minutes = minutes;
  const coros = parseCoros(v.coros);
  if (coros) w.coros = coros;
  return w;
}

function parsePlanned(v: unknown): Planned | null {
  if (!obj(v) || typeof v.id !== 'string' || typeof v.day !== 'string' || !DAY.test(v.day)) return null;
  const workout = parseWorkout(v.workout);
  if (!workout) return null;
  const p: Planned = { id: v.id, day: v.day, workout };
  if (typeof v.applied === 'string') p.applied = v.applied;
  return p;
}

function parsePlan(v: unknown): TrainingPlan | null {
  if (!obj(v) || typeof v.id !== 'string') return null;
  const weeks = Math.max(1, Math.min(52, Math.round(num(v.weeks) ?? 1)));
  const phases = (Array.isArray(v.phases) ? v.phases : []).flatMap((p) => {
    const phase = obj(p) ? oneOf(PHASES, p.phase) : undefined;
    const n = obj(p) ? num(p.weeks) : undefined;
    return phase && n && n > 0 ? [{ phase, weeks: Math.round(n) }] : [];
  });
  const days = (Array.isArray(v.days) ? v.days : []).flatMap((d) => {
    if (!obj(d)) return [];
    const day = num(d.day);
    if (day === undefined || day < 0 || day >= weeks * 7) return [];
    const workouts = Array.isArray(d.workouts) ? d.workouts.map(parseWorkout).filter((w): w is Workout => !!w) : [];
    return workouts.length ? [{ day: Math.round(day), workouts }] : [];
  });
  const plan: TrainingPlan = { id: v.id, name: str(v.name, 90), overview: str(v.overview), weeks, phases, days };
  if (obj(v.coros) && typeof v.coros.planId === 'string' && typeof v.coros.sum === 'string') {
    plan.coros = { planId: v.coros.planId, sum: v.coros.sum };
    if (typeof v.coros.start === 'string') plan.coros.start = v.coros.start;
    if (typeof v.coros.status === 'string') plan.coros.status = v.coros.status;
  }
  return plan;
}

function parseApplied(v: unknown): Applied | null {
  return obj(v) && typeof v.id === 'string' && typeof v.plan === 'string' && typeof v.start === 'string' && DAY.test(v.start) ? { id: v.id, plan: v.plan, start: v.start, ...(typeof v.race === 'string' && DAY.test(v.race) ? { race: v.race } : {}) } : null;
}

const list = <T>(v: unknown, parse: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(parse).filter((x): x is T => x !== null) : []);

export function parsePlanFile(v: unknown): PlanFile {
  if (!obj(v)) return { ...EMPTY_PLAN };
  const file: PlanFile = {
    library: list(v.library, parseWorkout),
    schedule: list(v.schedule, parsePlanned).sort((a, b) => a.day.localeCompare(b.day)),
    plans: list(v.plans, parsePlan),
    applied: list(v.applied, parseApplied),
  };
  if (typeof v.imported === 'string') file.imported = v.imported;
  return file;
}

export async function readPlan(folder: DataFolder): Promise<PlanFile> {
  return parsePlanFile(await readJson(folder, PATHS.plan));
}

/** Raised when the planner's file was written: what shows it reads it again. */
// i18n-ignore
export const PLAN_CHANGED = 'isostride:plan';

/** What was changed in the planner's file from `from` to `to`, made to the file as it is now: another tab or the agent may have planned more since. */
export function changePlan(folder: DataFolder, from: PlanFile, to: PlanFile): Promise<PlanFile> {
  return alone(PATHS.plan, async () => {
    const now = await readPlan(folder), id = (x: { id: string }) => x.id;
    const next: PlanFile = {
      ...now,
      library: rebaseList(now.library, from.library, to.library, id),
      schedule: rebaseList(now.schedule, from.schedule, to.schedule, id).sort((a, b) => a.day.localeCompare(b.day)),
      plans: rebaseList(now.plans, from.plans, to.plans, id),
      applied: rebaseList(now.applied, from.applied, to.applied, id),
      ...(to.imported !== from.imported ? { imported: to.imported } : {}),
    };
    await writePlan(folder, next);
    return next;
  });
}

export async function writePlan(folder: DataFolder, file: PlanFile): Promise<void> {
  await writeJson(folder, PATHS.plan, file);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PLAN_CHANGED));
}
