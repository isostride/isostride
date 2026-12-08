import { isRepeat, isStructured, type Intensity, type IntensityMetric, type Section, type Sport, type Step, type StepKind, type TargetType, type Workout } from './types';

/**
 * A workout as a course of COROS's MCP server and back (ADR "COROS through its MCP server"): the same steps,
 * targets and intensities, so a workout sent and read again is the one sent. Its numbers are COROS's codes:
 * sectionType 1 warm-up, 2 training, 3 recovery, 4 cool-down; targetType 1 distance (m), 2 time (s), 3 climb (m),
 * 4 open; intensityType 1 heart rate, 2 pace, 3 % effort threshold pace, 4 power; sportType 1 running, 5 trail.
 */

export interface CourseSection {
  sectionType?: number;
  targetType?: number;
  targetValue?: number;
  intensityType?: number;
  sectionIntensity?: number;
  intensityPercentStart?: number;
  intensityPercentEnd?: number;
  intensityValueStart?: number;
  intensityValueEnd?: number;
  intervalGroup?: boolean;
  repeats?: number;
  sets?: CourseSection[];
}

export interface Course {
  courseName: string;
  courseDescription: string;
  sportType: number;
  sections: CourseSection[];
  dayNo?: number;
}

const KIND_CODE: Record<StepKind, number> = { warmup: 1, run: 2, recovery: 3, cooldown: 4 };
const TARGET_CODE: Record<TargetType, number> = { distance: 1, time: 2, climb: 3, open: 4 };
const METRIC_CODE: Record<IntensityMetric, number> = { hr: 1, pace: 2, effort: 3, power: 4 };
const SPORT_CODE: Partial<Record<Sport, number>> = { run: 1, trail: 5 };
const back = <K extends string>(codes: Record<K, number>, n: unknown): K | undefined => (Object.keys(codes) as K[]).find((k) => codes[k] === n);

/** COROS's sport code of a sport: running 1, trail running 5; else null (not sent). */
export const sportCode = (s: Sport): number | null => SPORT_CODE[s] ?? null;
const BY_CODE: Record<number, Sport> = { 1: 'run', 5: 'trail', 2: 'bike', 3: 'swim', 4: 'strength' };
const BY_NAME: [RegExp, Sport][] = [[/trail/, 'trail'], [/run/, 'run'], [/bik|cycl|rid/, 'bike'], [/swim/, 'swim'], [/strength/, 'strength']];
/** The sport of a COROS sport code, or of the name its texts give ("Running", "Trail Run", "Strength"); else another. */
export function sportOf(code: number | null, name = ''): Sport {
  const n = name.toLowerCase();
  return (code !== null ? BY_CODE[code] : undefined) ?? BY_NAME.find(([r]) => r.test(n))?.[1] ?? OTHER;
}
// i18n-ignore
const OTHER: Sport = 'other';

const int = (v: number) => Math.round(v);

function stepToSection(s: Step): CourseSection {
  const out: CourseSection = { sectionType: KIND_CODE[s.kind], targetType: TARGET_CODE[s.target] };
  if (s.target !== 'open' && s.value !== undefined) out.targetValue = int(s.value);
  const i = s.intensity;
  if (i) {
    out.intensityType = METRIC_CODE[i.metric];
    if (i.zone !== undefined) out.sectionIntensity = int(i.zone);
    else if (i.percent) [out.intensityPercentStart, out.intensityPercentEnd] = [int(i.percent[0]), int(i.percent[1])];
    else if (i.range) [out.intensityValueStart, out.intensityValueEnd] = [int(i.range[0]), int(i.range[1])];
  }
  return out;
}

/** A workout as COROS's course; its description is its name when it has none (COROS asks for one). */
export function toCourse(w: Workout): Course {
  return {
    courseName: w.name.trim().slice(0, 100) || 'Workout', // i18n-ignore: a name COROS needs when the runner gave none
    courseDescription: w.description.trim() || w.name.trim() || 'Workout', // i18n-ignore: as above
    sportType: sportCode(w.sport) ?? 1,
    sections: w.sections.map((s) => (isRepeat(s) ? { intervalGroup: true, repeats: int(s.repeat), sets: s.steps.map(stepToSection) } : stepToSection(s))),
  };
}

function sectionToStep(c: CourseSection): Step {
  const kind = back(KIND_CODE, c.sectionType) ?? 'run';
  const target = back(TARGET_CODE, c.targetType) ?? 'open';
  const step: Step = { kind, target };
  if (target !== 'open' && typeof c.targetValue === 'number' && c.targetValue > 0) step.value = c.targetValue;
  const metric = back(METRIC_CODE, c.intensityType);
  if (metric) {
    const intensity: Intensity = { metric };
    if (typeof c.sectionIntensity === 'number') intensity.zone = c.sectionIntensity;
    else if (typeof c.intensityPercentStart === 'number' && typeof c.intensityPercentEnd === 'number') intensity.percent = [c.intensityPercentStart, c.intensityPercentEnd];
    else if (typeof c.intensityValueStart === 'number' && typeof c.intensityValueEnd === 'number') intensity.range = [Math.min(c.intensityValueStart, c.intensityValueEnd), Math.max(c.intensityValueStart, c.intensityValueEnd)];
    if (intensity.zone !== undefined || intensity.percent || intensity.range) step.intensity = intensity;
  }
  return step;
}

/** COROS's course as a workout of the given id (its steps; a sport COROS has no steps for keeps none). */
export function fromCourse(c: Course, id: string): Workout {
  const sport = sportOf(c.sportType);
  const sections: Section[] = (c.sections ?? []).map((s) => (s.intervalGroup ? { repeat: Math.max(1, s.repeats ?? 1), steps: (s.sets ?? []).map(sectionToStep) } : sectionToStep(s)));
  return { id, name: c.courseName ?? '', description: c.courseDescription ?? '', sport, sections: isStructured(sport) ? sections : [] };
}

/** A fingerprint of what a workout is (its name, description, sport and steps): two equal workouts have the same. */
export function sumOf(w: Workout): string {
  const text = JSON.stringify([w.name.trim(), w.description.trim(), w.sport, w.minutes ?? null, toCourse(w).sections]);
  // FNV-1a, 32 bits: enough to tell a change, not a secret.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** Why a workout cannot go to COROS as it is: each a problem's key and its step (1 up, in the order shown; 0 the workout). */
export interface CourseProblem {
  key: 'sport' | 'empty' | 'target' | 'value' | 'metric' | 'format' | 'percent' | 'range' | 'zone' | 'repeat' | 'repeatSteps';
  step: number;
}

/**
 * What COROS would refuse (its rules for a course, as its MCP server states them): running ends a step by a
 * distance, a time or the lap button, trail running by a distance, a climb or the lap button; running holds the
 * heart rate, the pace or the power, trail running the effort pace too; the power only as a range of watts,
 * the effort pace only as a zone or percent; zones 1–6; percent of the threshold heart rate 20–120, of the
 * threshold pace 20–140; heart rate 30–240 bpm, pace 120–1499 s/km, power 10–2000 W; 1–20 repeats of steps of
 * the run and the recovery.
 */
export function courseProblems(w: Workout): CourseProblem[] {
  const out: CourseProblem[] = [];
  if (!isStructured(w.sport)) return [{ key: 'sport', step: 0 }];
  if (!w.sections.length) return [{ key: 'empty', step: 0 }];
  const trail = w.sport === 'trail';
  let n = 0;
  const check = (s: Step, inRepeat: boolean) => {
    n++;
    if (inRepeat && s.kind !== 'run' && s.kind !== 'recovery') out.push({ key: 'repeatSteps', step: n });
    if (s.target === (trail ? 'time' : 'climb')) out.push({ key: 'target', step: n });
    if (s.target !== 'open' && !(typeof s.value === 'number' && s.value >= 1)) out.push({ key: 'value', step: n });
    const i = s.intensity;
    if (!i) return;
    if (i.metric === 'effort' && !trail) out.push({ key: 'metric', step: n });
    const forms = [i.zone !== undefined, !!i.percent, !!i.range].filter(Boolean).length;
    if (forms !== 1 || (i.metric === 'power' && !i.range) || (i.metric === 'effort' && i.range)) { out.push({ key: 'format', step: n }); return; }
    if (i.zone !== undefined && !(Number.isInteger(i.zone) && i.zone >= 1 && i.zone <= 6)) out.push({ key: 'zone', step: n });
    if (i.percent) {
      const hi = i.metric === 'hr' ? 120 : 140;
      if (!(i.percent[0] >= 20 && i.percent[0] < i.percent[1] && i.percent[1] <= hi)) out.push({ key: 'percent', step: n });
    }
    if (i.range) {
      const [lo, hi] = i.metric === 'hr' ? [30, 240] : i.metric === 'pace' ? [120, 1499] : [10, 2000];
      if (!(i.range[0] >= lo && i.range[1] <= hi && i.range[0] <= i.range[1])) out.push({ key: 'range', step: n });
    }
  };
  for (const s of w.sections) {
    if (isRepeat(s)) {
      if (!(Number.isInteger(s.repeat) && s.repeat >= 1 && s.repeat <= 20)) out.push({ key: 'repeat', step: n + 1 });
      if (!s.steps.length) out.push({ key: 'empty', step: n + 1 });
      for (const x of s.steps) check(x, true);
    } else check(s, false);
  }
  return out;
}
