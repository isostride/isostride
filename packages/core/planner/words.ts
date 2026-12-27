import { duration } from '@isostride/core/format';
import { dateText, distanceUnit, fromPace, msg, number, paceUnit, t, toDistance, toPace } from '@isostride/core/i18n';
import { minSec } from '@isostride/core/kernel';
import { isRepeat, type Anchors, type Compliance, type Intensity, type IntensityMetric, type Phase, type Sport, type Step, type StepKind, type TargetType, type Workout } from '@isostride/core/plan';
import { LOAD_MODELS } from '@isostride/core/settings';

/** A day, yyyy-mm-dd, in the words of the language in use. */
export const dayText = (day: string, opts: Intl.DateTimeFormatOptions): string => dateText(new Date(`${day}T12:00:00`), opts);
export const DAY_SHORT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
export const DAY_LONG: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };

/** The unit of the load model of Settings a plan is estimated by. */
export const loadUnit = (a: Anchors): string => LOAD_MODELS.find((m) => m.key === a.load)?.unit ?? '';

/** What a workout comes to in one line: "8.2 km · 45:00", its load after it when its unit is given; no distance without one. */
export function estimateText(e: { seconds: number; metres: number; load?: number }, unit?: string): string {
  const parts = [...(e.metres > 0 ? [`${number(toDistance(e.metres), 1)} ${distanceUnit()}`] : []), duration(e.seconds)];
  if (unit !== undefined && e.load !== undefined) parts.push(`${Math.round(e.load)} ${unit}`);
  return parts.join(' · ');
}

/** The words of the planner: its sports, steps, targets, intensities and phases, in English, said in the language in use with t(). */
export const SPORT_WORDS: Record<Sport, string> = { run: msg('Run'), trail: msg('Trail run'), bike: msg('Ride'), swim: msg('Swim'), strength: msg('Strength'), other: msg('Other') };
export const STEP_WORDS: Record<StepKind, string> = { warmup: msg('Warm-up'), run: msg('Run'), recovery: msg('Recovery'), cooldown: msg('Cool-down') };
export const TARGET_WORDS: Record<TargetType, string> = { distance: msg('Distance'), time: msg('Time'), climb: msg('Climb'), open: msg('Lap button') };
export const METRIC_WORDS: Record<IntensityMetric, string> = { hr: msg('Heart rate'), pace: msg('Pace'), effort: msg('Effort pace'), power: msg('Power') };
export const PHASE_WORDS: Record<Phase, string> = { preparation: msg('Preparation'), base: msg('Base'), build: msg('Build'), peak: msg('Peak'), race: msg('Race'), transition: msg('Transition') };
export const COMPLIANCE_WORDS: Record<Compliance, string> = { upcoming: msg('Planned'), today: msg('Today'), done: msg('Done as planned'), under: msg('Short of the plan'), over: msg('Beyond the plan'), missed: msg('Missed'), past: msg('Past') };
/** The mark of how a planned workout went, the same on the Log's calendar and on the plan's grid; none for one still to come. */
// i18n-ignore
export const COMPLIANCE_MARKS: Partial<Record<Compliance, string>> = { done: '✓', under: '▼', over: '▲', missed: '✕' };
export const PROBLEM_WORDS: Record<string, string> = {
  sport: msg('COROS takes the steps of a run or a trail run only.'),
  empty: msg('A workout needs a step, a repeat needs a step.'),
  target: msg('A run ends a step by distance, time or the lap button; a trail run by distance, climb or the lap button.'),
  value: msg('Give the step its distance, time or climb.'),
  metric: msg('The effort pace is for a trail run.'),
  format: msg('Power is held as a range of watts; the effort pace as a zone or percent.'),
  percent: msg('Percent of the threshold: 20–120 for heart rate, 20–140 for pace, low below high.'),
  range: msg('Out of range: heart rate 30–240 bpm, pace 2:00–24:59 /km, power 10–2000 W.'),
  zone: msg('Zones run 1 to 6.'),
  repeat: msg('A repeat runs 1 to 20 times.'),
  repeatSteps: msg('A repeat holds run and recovery steps only.'),
};

/** A pace in s/km as typed in the unit shown ("4:05"), or a pace read from it; null when it does not read. */
export const paceField = (sPerKm: number): string => minSec(toPace(sPerKm));
export function readPace(text: string): number | null {
  const m = text.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  return m ? Math.round(fromPace(Number(m[1]) * 60 + Number(m[2]))) : null;
}
/** A time in s as typed ("45:00", "1:05:00", "90" minutes), or read back. */
export const timeField = (s: number): string => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(Math.round(s % 60)).padStart(2, '0')}` : minSec(s));
export function readTime(text: string): number | null {
  const v = text.trim();
  if (/^\d+(?:[.,]\d+)?$/.test(v)) return Math.round(Number(v.replace(',', '.')) * 60);
  const m = v.match(/^(?:(\d+):)?(\d{1,2}):([0-5]\d)$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/** A step's target in words: "2 km", "10:00", "150 m up", "to the lap button". */
export function targetText(s: Step): string {
  if (s.target === 'open') return t('to the lap button');
  if (s.target === 'time') return timeField(s.value ?? 0);
  if (s.target === 'climb') return t('{m} m up', { m: number(s.value ?? 0) });
  const d = toDistance(s.value ?? 0);
  return d < 1 ? `${number(s.value ?? 0)} m` : `${number(d, d % 1 ? 2 : 0)} ${distanceUnit()}`;
}

/** An intensity in words: "Z2 HR", "4:00–4:06 /km", "70–80 % LTHR", "250–270 W". */
export function intensityText(i: Intensity | undefined): string {
  if (!i) return t('any intensity');
  const what = i.metric === 'hr' ? t('HR') : i.metric === 'power' ? t('power') : i.metric === 'effort' ? t('effort pace') : t('pace');
  if (i.zone !== undefined) return `Z${i.zone} ${what}`;
  if (i.percent) return t('{lo}–{hi} % of threshold {what}', { lo: i.percent[0], hi: i.percent[1], what });
  if (i.range) {
    if (i.metric === 'pace') return `${paceField(i.range[0])}–${paceField(i.range[1])} ${paceUnit()}`;
    return `${i.range[0]}–${i.range[1]} ${i.metric === 'hr' ? 'bpm' : 'W'}`;
  }
  return what;
}

/** A workout's steps in one line: "2 km warm-up · 3 × (10:00 Z4 + 2:00) · 1.5 km cool-down". */
export function stepsLine(w: Workout): string {
  const one = (s: Step) => `${targetText(s)} ${s.kind === 'run' ? '' : t(STEP_WORDS[s.kind]).toLowerCase()}`.trim();
  return w.sections.map((s) => (isRepeat(s) ? `${s.repeat} × (${s.steps.map(one).join(' + ')})` : one(s))).join(' · ');
}
