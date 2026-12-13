import { isoDay, mondayOf, planDay, type Part, type PlannedRun } from './plan';
import { STORY_WEEKS } from './runner';
import { WORDS, type DemoLang, type Words } from './words';

/**
 * The demo runner's planner (user/plan.json, in the shapes core/plan reads): two plans of weeks made from the
 * story's own days, so that what was planned is what was run and what is ahead is what a demo opened again
 * will run. The eight weeks of autumn races before today, applied to the calendar, matched by the runs done;
 * the eight weeks after the season (a break, then a base), applied from next Monday; the library holds every
 * session of both and the easy run, the easy run with strides and the long run planned most often. Plain objects, as the other user files are (this part
 * imports no other).
 */

type Intensity = { metric: 'hr' | 'pace'; zone: number };
interface Step { kind: 'warmup' | 'run' | 'recovery' | 'cooldown'; target: 'distance' | 'time'; value: number; intensity: Intensity }
interface Repeat { repeat: number; steps: Step[] }
type Section = Step | Repeat;
interface Workout { id: string; name: string; description: string; sport: 'run'; sections: Section[] }

/** The weeks of each plan: the last eight of the story (its autumn races) and the eight after it. */
export const DEMO_PLAN_WEEKS = 8;
const AUTUMN_FROM = STORY_WEEKS - DEMO_PLAN_WEEKS;
const BASE_FROM = STORY_WEEKS;

const hr = (zone: number): Intensity => ({ metric: 'hr', zone });
const pace = (zone: number): Intensity => ({ metric: 'pace', zone });

/** A part of a run as a step of the planner: how the watch would be told to run it. */
function stepOf(p: Part, i: number, parts: Part[]): Step {
  const alone = parts.length === 1;
  const target = p.metres !== undefined ? 'distance' : 'time';
  // A whole easy or long run planned in kilometres; the parts of a session to the 100 m or to 5 s; a rep as it is.
  const value = p.metres !== undefined
    ? p.kind === 'rep' || p.kind === 'race' ? Math.round(p.metres) : Math.round(p.metres / (alone ? 1000 : 100)) * (alone ? 1000 : 100)
    : Math.round(p.seconds! / 5) * 5;
  const warmup = i === 0 && p.lap && !alone;
  const cooldown = i === parts.length - 1 && p.lap && !alone;
  switch (p.kind) {
    case 'easy': return { kind: warmup ? 'warmup' : cooldown ? 'cooldown' : 'run', target, value, intensity: hr(warmup || cooldown ? 1 : 2) };
    case 'steady': return { kind: 'run', target, value, intensity: hr(p.share >= 0.94 ? 4 : p.share >= 0.85 ? 3 : 2) };
    case 'jog':
    case 'float': return { kind: 'recovery', target, value, intensity: hr(1) };
    default: return { kind: 'run', target, value, intensity: pace(p.share >= 1 ? 5 : 4) };
  }
}

const same = (a: Step, b: Step) => a.kind === b.kind && a.target === b.target && a.value === b.value && a.intensity.metric === b.intensity.metric && a.intensity.zone === b.intensity.zone;

/** The steps with each run of repetitions and their recoveries as one repeat, the recovery its mean to 15 s. */
function grouped(steps: Step[]): Section[] {
  const out: Section[] = [];
  for (let i = 0; i < steps.length;) {
    const work = steps[i];
    const rest = steps[i + 1];
    let n = 0;
    if (work.kind === 'run' && rest?.kind === 'recovery') {
      while (steps[i + 2 * n] && same(steps[i + 2 * n], work) && steps[i + 2 * n + 1]?.kind === 'recovery' && steps[i + 2 * n + 1].target === rest.target) n++;
    }
    if (n < 2) { out.push(work); i++; continue; }
    const rests = Array.from({ length: n }, (_, k) => steps[i + 2 * k + 1].value);
    const mean = rests.reduce((a, b) => a + b, 0) / n;
    out.push({ repeat: n, steps: [work, { ...rest, value: rest.target === 'time' ? Math.round(mean / 15) * 15 : Math.round(mean) }] });
    i += 2 * n;
  }
  return out;
}

/** The workout of a run of the story: its title, or the kind and length of a run without one. */
function workoutOf(run: PlannedRun, id: string, w: Words): Workout {
  const metres = run.parts.reduce((a, p) => a + (p.metres ?? p.seconds! * p.share * run.cs), 0);
  const km = Math.round(metres / 1000);
  const name = run.title ?? (run.kind === 'long' ? w.planner.long(km) : run.parts.some((p) => p.kind === 'stride') ? w.planner.strides(km) : w.planner.easy(km));
  return { id, name, description: w.planner.about[run.kind], sport: 'run', sections: grouped(run.parts.map(stepOf)) };
}

/** user/plan.json of a demo anchored on a day: the library, the two plans, both on the calendar. */
export function demoPlanner(anchor: number, lang: DemoLang): Record<string, unknown> {
  const w = WORDS[lang];
  const library = new Map<string, { workout: Workout; kind: PlannedRun['kind']; group: string; count: number }>();
  const schedule: { id: string; day: string; workout: Workout; applied: string }[] = [];
  const plan = (key: 'autumn' | 'base', from: number, phases: { phase: string; weeks: number }[]) => {
    const id = `tp-demo-${key}`;
    const applied = `a-demo-${key}`;
    const monday = mondayOf(from, anchor);
    const days: { day: number; workouts: Workout[] }[] = [];
    for (let d = 0; d < DEMO_PLAN_WEEKS * 7; d++) {
      const run = planDay(monday + d, anchor, lang);
      if (!run) continue;
      const day = isoDay(monday + d);
      const workout = workoutOf(run, `w-demo-${day}`, w);
      days.push({ day: d, workouts: [{ ...workout, id: `${id}-${d}` }] });
      schedule.push({ id: `p-demo-${day}`, day, workout, applied });
      if (run.kind === 'race' || run.kind === 'test') continue;
      const kept = library.get(workout.name);
      if (kept) kept.count++;
      else library.set(workout.name, { workout, kind: run.kind, group: run.title ? workout.name : `${run.kind}${run.parts.some((p) => p.kind === 'stride') ? '+' : ''}`, count: 1 });
    }
    return { plan: { id, name: w.planner[key].name, overview: w.planner[key].overview, weeks: DEMO_PLAN_WEEKS, phases, days }, applied: { id: applied, plan: id, start: isoDay(monday) } };
  };
  const autumn = plan('autumn', AUTUMN_FROM, [{ phase: 'peak', weeks: 4 }, { phase: 'race', weeks: 4 }]);
  const base = plan('base', BASE_FROM, [{ phase: 'transition', weeks: 2 }, { phase: 'base', weeks: 6 }]);
  // The library in the order a runner would keep it: the sessions first, then the long runs, then the easy runs.
  // Of the runs without a title (easy, easy with strides, long), the one planned most often; the library in the order a runner
  // would keep it: the sessions first, then the long runs, then the easy runs.
  const most = new Map<string, { name: string; count: number }>();
  for (const [name, x] of library) if ((most.get(x.group)?.count ?? 0) < x.count) most.set(x.group, { name, count: x.count });
  const order = (kind: PlannedRun['kind']) => (kind === 'long' ? 1 : kind === 'easy' ? 2 : 0);
  return {
    library: [...library.entries()].filter(([name, x]) => most.get(x.group)!.name === name).sort((a, b) => order(a[1].kind) - order(b[1].kind))
      .map(([, x], i) => ({ ...x.workout, id: `w-demo-${i + 1}` })),
    schedule,
    plans: [autumn.plan, base.plan],
    applied: [autumn.applied, base.applied],
  };
}
