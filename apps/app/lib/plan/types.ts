/**
 * The training planner (the runner's "jesli chodzi o mozliwosci planowania to wszystko to co jest w coros hub",
 * 8 Dec 2026): workouts built step by step, kept in a library, put on days of the Log's calendar, and plans of
 * weeks applied to the calendar. A workout has the shape of a course of COROS's MCP server (its sections,
 * interval groups, targets and intensities), so that it goes to COROS and comes back from it as it is ("cce
 * mozliwosc importu i eksprotu ... przez mcp corosa"). Running and trail running have their structure; another
 * sport is an entry of the calendar only, its name, minutes and note ("Bieg + trail").
 */

/** What is trained. Running and trail running are built step by step; the others are entries of the calendar. */
export type Sport = 'run' | 'trail' | 'bike' | 'swim' | 'strength' | 'other';
export const SPORTS: readonly Sport[] = ['run', 'trail', 'bike', 'swim', 'strength', 'other'];
/** The sports a workout of steps is built for (and sent to COROS). */
export const STRUCTURED: readonly Sport[] = ['run', 'trail'];
export const isStructured = (s: Sport): boolean => STRUCTURED.includes(s);

/** A step's part of the workout: COROS's warm-up, training, recovery and cool-down. */
export type StepKind = 'warmup' | 'run' | 'recovery' | 'cooldown';
export const STEP_KINDS: readonly StepKind[] = ['warmup', 'run', 'recovery', 'cooldown'];

/** How a step ends: after a distance (m), a time (s), a climb (m, trail running only), or at the lap button. */
export type TargetType = 'distance' | 'time' | 'climb' | 'open';
export const TARGET_TYPES: readonly TargetType[] = ['distance', 'time', 'climb', 'open'];

/** What a step's intensity is held by: heart rate, pace, the effort pace on a slope (trail running), power. */
export type IntensityMetric = 'hr' | 'pace' | 'effort' | 'power';
export const INTENSITY_METRICS: readonly IntensityMetric[] = ['hr', 'pace', 'effort', 'power'];

/**
 * A step's intensity, in one of three forms: a zone (1–6), a range of percent of the threshold (of the lactate
 * threshold heart rate, of the threshold pace), or a range in the metric's own unit (bpm, s/km, W).
 */
export interface Intensity {
  metric: IntensityMetric;
  zone?: number;
  /** % of the threshold, low then high */
  percent?: [number, number];
  /** bpm, s/km or W, low then high */
  range?: [number, number];
}

export interface Step {
  kind: StepKind;
  target: TargetType;
  /** m for a distance or a climb, s for a time; none for open */
  value?: number;
  /** none: no intensity asked */
  intensity?: Intensity;
}

/** Steps repeated (COROS's interval group): its steps are of the run and the recovery only. */
export interface Repeat {
  repeat: number;
  steps: Step[];
}

export type Section = Step | Repeat;
export const isRepeat = (s: Section): s is Repeat => 'repeat' in s;

/** Where a workout is on COROS, as the import read it or the export left it. */
export interface CorosRef {
  /** a workout of the library */
  workoutId?: string;
  /** a workout on the schedule: its day there, yyyy-mm-dd, and its id on that day */
  date?: string;
  idInPlan?: string;
  /** the plan of COROS it belongs to */
  planId?: string;
  /** the fingerprint of the workout as COROS has it: one changed here since differs (sumOf) */
  sum: string;
  /** COROS's own estimate, as it said it: s, m, its load (TL) */
  seconds?: number;
  metres?: number;
  load?: number;
}

export interface Workout {
  id: string;
  name: string;
  description: string;
  sport: Sport;
  /** the steps; empty for a sport without structure */
  sections: Section[];
  /** the planned time of a sport without structure, minutes */
  minutes?: number;
  coros?: CorosRef;
}

/** A workout on a day of the calendar: a copy of its own, as on COROS, changed without changing the library's. */
export interface Planned {
  id: string;
  /** yyyy-mm-dd */
  day: string;
  workout: Workout;
  /** the application of a plan it came with (Applied.id) */
  applied?: string;
}

/** A phase of a plan, as COROS's periodization names them. */
export type Phase = 'preparation' | 'base' | 'build' | 'peak' | 'race' | 'transition';
export const PHASES: readonly Phase[] = ['preparation', 'base', 'build', 'peak', 'race', 'transition'];

/** A day of a plan: its number from the Monday of the plan's first week (0), and its workouts. */
export interface PlanDay {
  day: number;
  workouts: Workout[];
}

/** A plan of weeks, not tied to dates until it is applied to the calendar. */
export interface TrainingPlan {
  id: string;
  name: string;
  overview: string;
  weeks: number;
  /** in order, their weeks adding up to the plan's */
  phases: { phase: Phase; weeks: number }[];
  days: PlanDay[];
  /** the plan on COROS it was read from or sent to */
  coros?: { planId: string; sum: string; start?: string; status?: string };
}

/** A plan applied to the calendar from a Monday. */
export interface Applied {
  id: string;
  plan: string;
  /** yyyy-mm-dd, the Monday of its first week */
  start: string;
  /** yyyy-mm-dd, the race day it was applied to end in the week of: the day the forecast of form is for */
  race?: string;
}

/** user/plan.json: the planner's library, calendar and plans. */
export interface PlanFile {
  library: Workout[];
  schedule: Planned[];
  plans: TrainingPlan[];
  applied: Applied[];
  /** the last import from COROS, an ISO time */
  imported?: string;
}

export const EMPTY_PLAN: PlanFile = { library: [], schedule: [], plans: [], applied: [] };
