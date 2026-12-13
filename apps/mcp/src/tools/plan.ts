import { z } from 'zod';
import { PATHS, readRunFile } from '@isostride/core/fs';
import type { IndexedRun } from '@isostride/core/kernel';
import {
  INTENSITY_METRICS, PHASES, SPORTS, STEP_KINDS, TARGET_TYPES, addPlanned, appliedProgress, appliedWithin, applyPlan, complianceOf, copyPlanned, copyWorkout, courseProblems, dayAfter, estimate, loadJump, matchRuns, mondayOfDay, movePlanned, newId,
  nextRace, parseWorkout, planNow, readPlan, removePlan, removePlanned, removeWorkout, savePlan, saveWorkout, startForEnd, todayDay, totalsOf, unapplyPlan, updatePlanned, workoutOfLaps, writePlan,
  type Anchors, type DoneRun, type PlanFile, type TrainingPlan, type Workout,
} from '@isostride/core/plan';
import { COMPLIANCE_WORDS, PROBLEM_WORDS, loadUnit, planForecast, starterWorkouts } from '@isostride/core/planner';
import { day, runId, tool, two } from '../tool';
import { clock, formRow, kept, plannedRow, round, workoutRow } from '../words';
import { ToolError, dayOfRun, type Workspace } from '../workspace';

const pair = two(z.number());
const intensity = z.object({
  metric: z.enum(INTENSITY_METRICS), zone: z.number().int().min(1).max(6).optional(), percent: pair.optional().describe('of the threshold, low and high'), range: pair.optional().describe('bpm, s/km or W, low and high'),
}).strict().refine((v) => [v.zone, v.percent, v.range].filter((x) => x !== undefined).length === 1, 'one of zone, percent or range');
const step = z.object({
  kind: z.enum(STEP_KINDS), target: z.enum(TARGET_TYPES).describe('what ends the step; open: the lap button'), value: z.number().positive().optional().describe('s of a time, m of a distance or a climb'), intensity: intensity.optional(),
}).strict().refine((s) => s.target === 'open' || s.value !== undefined, 'a step takes a value, or the target open');
const section = z.union([step, z.object({ repeat: z.number().int().min(1).max(50), steps: z.array(step).min(1).max(20) }).strict()]);
/** A workout as the tools take it: the planner's own form, its id and what it knows of COROS apart. */
const workout = z.object({
  name: z.string().trim().min(1).max(100), description: z.string().max(2000).optional(), sport: z.enum(SPORTS).optional().describe('run by default'),
  sections: z.array(section).max(60).optional().describe('the steps in order; a repeat holds its own: {"repeat":6,"steps":[{"kind":"run","target":"distance","value":1000,"intensity":{"metric":"pace","zone":5}},{"kind":"recovery","target":"time","value":120}]}'),
  minutes: z.number().positive().max(1440).optional().describe('of a day with no steps, as strength'),
}).strict();

/** The workout read by the app's own reader, over the one it changes: its tie to COROS stays, so that a change is seen there. */
function workoutFrom(w: z.infer<typeof workout>, before?: Workout): Workout {
  const { coros } = before ?? {};
  const made = parseWorkout({ id: before?.id ?? newId('w'), description: before?.description ?? '', sport: before?.sport ?? 'run', sections: before?.sections ?? [], minutes: before?.minutes, ...w, ...(coros ? { coros } : {}) });
  if (!made) throw new ToolError('This workout does not read.');
  if (!made.sections.length && !made.minutes) throw new ToolError('A workout takes steps, or minutes.');
  return made;
}
/** What the watch would not take of it, in words. */
const corosNotes = (w: Workout) => (w.sections.length ? [...new Set(courseProblems(w).map((p) => PROBLEM_WORDS[p.key]))] : []);
const notPast = (d: string) => { if (d < todayDay()) throw new ToolError(`${d} is gone by: nothing new is planned on a past day.`); };
const doneOf = (runs: IndexedRun[]): DoneRun[] => runs.map((r) => ({ id: r.id, day: dayOfRun(r), distance: r.distance, duration: r.duration, laps: r.laps }));
const plannedOf = (file: PlanFile, id: string) => file.schedule.find((p) => p.id === id) ?? (() => { throw new ToolError(`No planned workout ${id}: get_plan gives them.`); })();
const libraryOf = (file: PlanFile, id: string) => file.library.find((w) => w.id === id) ?? (() => { throw new ToolError(`No workout ${id} in the library: get_plan gives them.`); })();
const trainingPlanOf = (file: PlanFile, id: string) => file.plans.find((p) => p.id === id) ?? (() => { throw new ToolError(`No training plan ${id}: get_plan gives them.`); })();

/** A plan's weeks: what each comes to, and one that jumps over the weeks before it. */
function planRow(p: TrainingPlan, anchors: Anchors, full: boolean) {
  const weeks = Array.from({ length: p.weeks }, (_, w) => {
    const days = p.days.filter((d) => Math.floor(d.day / 7) === w).sort((a, b) => a.day - b.day);
    const t = totalsOf(days.flatMap((d) => d.workouts.map((x) => ({ id: '', day: '', workout: x }))), anchors);
    return { days, t };
  });
  return kept({
    id: p.id, name: p.name, overview: p.overview, weeks: p.weeks, phases: p.phases.map((x) => `${x.phase}: ${x.weeks}`), on_coros: p.coros ? true : null,
    by_week: weeks.map(({ days, t }, w) => {
      const jump = loadJump(weeks.map((x) => x.t.load), w);
      return kept({
        week: w + 1, workouts: t.count, km: round(t.metres / 1000, 1), time: clock(t.seconds), load: round(t.load), jump_over_the_weeks_before_percent: jump === null ? null : round(jump * 100),
        ...(full ? { days: days.map((d) => ({ day: (d.day % 7) + 1, workouts: d.workouts.map((x) => workoutRow(x, anchors, true)) })) } : {}),
      });
    }),
  });
}

/** A change of the planner's file, with the estimates of what it made. */
const change = <T,>(ws: Workspace, name: string, work: (file: PlanFile, anchors: Anchors) => Promise<{ file: PlanFile; summary: string; result?: T }>) => ws.change(name, async (folder) => {
  const anchors = await ws.anchors(await ws.settings());
  const made = await work(await readPlan(folder), anchors);
  await writePlan(folder, made.file);
  return { summary: made.summary, refresh: null, result: made.result };
});

export const planTools = [
  tool({
    name: 'get_plan', title: 'The training plan', kind: 'read',
    description: 'The planner: the workouts on the calendar with their estimated distance, time and load and how those past went, the library of workouts, the training plans and where they are applied, and the form the plan ahead leads to.',
    input: {
      from: day.optional().describe('this week\'s Monday by default'), to: day.optional().describe('five weeks on by default'),
      steps: z.boolean().optional().describe('the workouts of the calendar and the library with their steps in full'),
      plan: z.string().optional().describe('a training plan\'s id: every day of it in full'),
    },
    run: async (ws, a) => {
      const today = todayDay();
      const [runs, settings, file] = [await ws.runs(), await ws.settings(), await readPlan(ws.folder)];
      const anchors = await ws.anchors(settings);
      if (a.plan) return planRow(trainingPlanOf(file, a.plan), anchors, true);
      const from = a.from ?? mondayOfDay(today);
      const to = a.to ?? dayAfter(from, 41);
      const done = doneOf(runs);
      const planned = file.schedule.filter((p) => p.day >= from && p.day <= to);
      const matched = matchRuns(planned, done.filter((r) => r.day >= from && r.day <= to), anchors);
      const loaded = runs.flatMap((r) => (typeof r.load === 'number' ? [{ startTime: r.startTime, load: r.load }] : []));
      const race = nextRace(file, today);
      const f = planForecast(loaded, file.schedule, anchors, settings.performance, today, race);
      const now = planNow(file, done, anchors, today);
      return kept({
        load_unit: loadUnit(anchors),
        calendar: planned.map((p) => { const run = matched.get(p.id) ?? null; const c = complianceOf(p, estimate(p.workout, anchors), run, today); return kept({ ...plannedRow(p, anchors, a.steps), status: COMPLIANCE_WORDS[c.status], of_the_plan_percent: c.ratio === null ? null : round(c.ratio * 100), done_as: run?.id }); }),
        weeks_ahead: Array.from({ length: 6 }, (_, w) => dayAfter(mondayOfDay(today), 7 * w)).map((monday) => { const t = totalsOf(file.schedule.filter((p) => p.day >= monday && p.day <= dayAfter(monday, 6)), anchors); return { week_from: monday, workouts: t.count, km: round(t.metres / 1000, 1), load: round(t.load) }; }).filter((w) => w.workouts),
        forecast: file.schedule.some((p) => p.day >= today) ? kept({ today: formRow(f.today), at_the_end: formRow(f.end), highest_form: formRow(f.peak), race_day: race, form_on_race_day: formRow(f.race) }) : null,
        library: file.library.map((w) => workoutRow(w, anchors, a.steps)),
        training_plans: file.plans.map((p) => planRow(p, anchors, false)),
        applied: file.applied.map((x) => kept({ id: x.id, plan: x.plan, name: file.plans.find((p) => p.id === x.plan)?.name, from: x.start, race_day: x.race, weeks: appliedProgress(file, x.id, done, anchors, today).map((w) => kept({ week: w.week, from: w.start, due: w.due, done: w.done, under: w.under, over: w.over, missed: w.missed, planned_load: round(w.planned), run_load: round(w.run) })) })),
        plan_now: now.applied,
      });
    },
  }),
  tool({
    name: 'save_workout', title: 'Save a workout to the library', kind: 'change',
    description: 'Adds a workout to the library, or changes the one named by id (what is left out stays). from_run makes it of the laps of a run; starters: true adds the four ready ones. To put it on a day: schedule_workout.',
    input: { id: z.string().optional(), workout: workout.partial().optional(), from_run: runId.optional(), starters: z.boolean().optional() },
    run: (ws, a) => change(ws, 'save_workout', async (file, anchors) => {
      if ([a.workout && !a.from_run, a.from_run, a.starters].filter(Boolean).length !== 1) throw new ToolError('Give one of workout, from_run or starters.');
      if (a.starters) return { file: starterWorkouts().reduce(saveWorkout, file), summary: 'Starter workouts added to the library' };
      let made: Workout;
      if (a.from_run) {
        const row = await ws.run(a.from_run);
        const run = await readRunFile(ws.folder, row.id);
        const of = run && workoutOfLaps(run.laps, a.workout?.name ?? row.title ?? `Workout of ${dayOfRun(row)}`);
        if (!of) throw new ToolError('The laps of this run make no workout: it needs faster laps among slower ones.');
        made = of;
      } else {
        const before = a.id ? libraryOf(file, a.id) : undefined;
        const name = a.workout!.name ?? before?.name;
        if (!name) throw new ToolError('A workout takes a name.');
        made = workoutFrom({ ...a.workout!, name }, before);
      }
      return { file: saveWorkout(file, made), summary: `Workout ${a.id ? 'changed' : 'added'}: ${made.name}`, result: kept({ workout: workoutRow(made, anchors, true), the_watch_would_refuse: corosNotes(made) }) };
    }),
  }),
  tool({
    name: 'delete_workout', title: 'Delete a workout of the library', kind: 'destructive',
    description: 'Takes a workout out of the library. Copies of it on the calendar stay.',
    input: { id: z.string() },
    run: (ws, a) => change(ws, 'delete_workout', async (file) => ({ file: removeWorkout(file, libraryOf(file, a.id).id), summary: `Workout deleted from the library: ${libraryOf(file, a.id).name}` })),
  }),
  tool({
    name: 'schedule_workout', title: 'Plan a workout', kind: 'change',
    description: 'Puts a workout on a day of the calendar, today or later: one of the library, or a new one written here. The day holds its own copy.',
    input: { day, library_id: z.string().optional(), workout: workout.optional(), keep_in_library: z.boolean().optional().describe('the new one kept in the library too') },
    run: (ws, a) => change(ws, 'schedule_workout', async (file, anchors) => {
      notPast(a.day);
      if (!a.library_id === !a.workout) throw new ToolError('Give library_id or workout.');
      const w = a.library_id ? libraryOf(file, a.library_id) : workoutFrom(a.workout!);
      const { file: next, planned } = addPlanned(a.keep_in_library && a.workout ? saveWorkout(file, w) : file, a.day, w);
      return { file: next, summary: `Planned on ${a.day}: ${w.name}`, result: kept({ planned: plannedRow(planned, anchors, true), the_watch_would_refuse: corosNotes(w) }) };
    }),
  }),
  tool({
    name: 'change_scheduled', title: 'Move, copy or edit a planned workout', kind: 'change',
    description: 'Moves a workout of the calendar to another day, copies it there, or changes it on its day (what is left out of workout stays). The library keeps its own.',
    input: { id: z.string().describe('from get_plan or get_log'), move_to: day.optional(), copy_to: day.optional(), workout: workout.partial().optional() },
    run: (ws, a) => change(ws, 'change_scheduled', async (file, anchors) => {
      const p = plannedOf(file, a.id);
      if (a.copy_to && (a.move_to || a.workout)) throw new ToolError('Copy on its own: then change the copy.');
      if (a.copy_to) {
        notPast(a.copy_to);
        const next = copyPlanned(file, p.id, a.copy_to);
        const copy = next.schedule.find((x) => !file.schedule.some((y) => y.id === x.id))!;
        return { file: next, summary: `Copied to ${a.copy_to}: ${p.workout.name}`, result: { planned: plannedRow(copy, anchors, true) } };
      }
      if (!a.move_to && !a.workout) throw new ToolError('Give move_to, copy_to or workout.');
      if (a.move_to && a.move_to !== p.day) notPast(a.move_to);
      let next = a.move_to ? movePlanned(file, p.id, a.move_to) : file;
      if (a.workout) next = updatePlanned(next, p.id, { workout: workoutFrom({ ...a.workout, name: a.workout.name ?? (p.workout.name || 'Workout') }, p.workout) });
      const now = plannedOf(next, p.id);
      return { file: next, summary: [a.move_to ? `Moved from ${p.day} to ${a.move_to}` : `Changed on ${p.day}`, now.workout.name].join(': '), result: { planned: plannedRow(now, anchors, true) } };
    }),
  }),
  tool({
    name: 'delete_scheduled', title: 'Take workouts off the calendar', kind: 'destructive',
    description: 'Takes planned workouts off the calendar. One already on COROS has to be removed in the COROS app too.',
    input: { ids: z.array(z.string()).min(1).max(200) },
    run: (ws, a) => change(ws, 'delete_scheduled', async (file) => {
      const gone = a.ids.map((id) => plannedOf(file, id));
      const there = gone.filter((p) => p.workout.coros?.idInPlan).length;
      return { file: gone.reduce((f, p) => removePlanned(f, p.id), file), summary: `Taken off the calendar: ${gone.map((p) => `${p.workout.name} (${p.day})`).join(', ').slice(0, 300)}`, ...(there ? { result: { still_on_coros: there } } : {}) };
    }),
  }),
  tool({
    name: 'save_training_plan', title: 'Write a training plan', kind: 'change',
    description: 'Adds a plan of several weeks, or changes the one named by id. days is the whole plan: each day (1 = Monday of week 1, 8 = Monday of week 2) with its workouts, new or of the library. days given with an id replace every day, or with keep_other_days: true only the days named (no workouts empties a day). It goes on the calendar with apply_training_plan. Read the weeks\' loads and jumps the answer gives.',
    input: {
      id: z.string().optional(), name: z.string().trim().min(1).max(90).optional(), overview: z.string().max(2000).optional(), weeks: z.number().int().min(1).max(52).optional(),
      phases: z.array(z.object({ phase: z.enum(PHASES), weeks: z.number().int().min(1) }).strict()).max(20).optional(),
      days: z.array(z.object({ day: z.number().int().min(1).max(364), workouts: z.array(z.union([workout, z.object({ library_id: z.string() }).strict()])).max(5) }).strict()).max(364).optional(),
      keep_other_days: z.boolean().optional().describe('with an id: only the days given change'),
    },
    run: (ws, a) => change(ws, 'save_training_plan', async (file, anchors) => {
      const before = a.id ? trainingPlanOf(file, a.id) : undefined;
      const given = (a.days ?? []).map((d) => ({ day: d.day - 1, workouts: d.workouts.map((w) => ('library_id' in w ? copyWorkout(libraryOf(file, w.library_id)) : workoutFrom(w))) }));
      const twice = given.find((d, i) => given.findIndex((x) => x.day === d.day) !== i);
      if (twice) throw new ToolError(`Day ${twice.day + 1} is given twice.`);
      const others = !before || (a.days && !a.keep_other_days) ? [] : before.days.filter((d) => !given.some((x) => x.day === d.day));
      const days = [...others, ...given].filter((d) => d.workouts.length).sort((x, y) => x.day - y.day);
      const longest = days.length ? Math.floor(days[days.length - 1].day / 7) + 1 : 1;
      const weeks = a.weeks ?? Math.max(before?.weeks ?? 1, longest);
      if (longest > weeks) throw new ToolError(`A day in week ${longest}, and the plan has ${weeks}.`);
      const phases = a.phases ?? before?.phases ?? [];
      const inPhases = phases.reduce((n, p) => n + p.weeks, 0);
      if (a.phases && inPhases > weeks) throw new ToolError(`The phases take ${inPhases} weeks, the plan ${weeks}.`);
      const name = a.name ?? before?.name;
      if (!name) throw new ToolError('A training plan takes a name.');
      const plan: TrainingPlan = { ...(before ?? { id: newId('t') }), name, overview: a.overview ?? before?.overview ?? '', weeks, phases, days };
      const refused = [...new Set(days.flatMap((d) => d.workouts.flatMap(corosNotes)))];
      return { file: savePlan(file, plan), summary: `Training plan ${before ? 'changed' : 'added'}: ${name}`, result: kept({ plan: planRow(plan, anchors, false), the_watch_would_refuse: refused }) };
    }),
  }),
  tool({
    name: 'delete_training_plan', title: 'Delete a training plan', kind: 'destructive',
    description: 'Deletes a training plan. Its workouts already on the calendar stay: remove_applied_plan takes those off.',
    input: { id: z.string() },
    run: (ws, a) => change(ws, 'delete_training_plan', async (file) => ({ file: removePlan(file, trainingPlanOf(file, a.id).id), summary: `Training plan deleted: ${trainingPlanOf(file, a.id).name}` })),
  }),
  tool({
    name: 'apply_training_plan', title: 'Put a training plan on the calendar', kind: 'destructive',
    description: 'Puts the plan\'s workouts on the calendar, week 1 from a Monday, or so that its last week is the week of a race. Days of the plan already gone by are left out. Refuses over a plan applied on these weeks, unless replace: true takes that one\'s workouts off from the start on.',
    input: { id: z.string(), from: day.optional().describe('its week is week 1'), race_day: day.optional(), replace: z.boolean().optional() },
    run: (ws, a) => change(ws, 'apply_training_plan', async (file) => {
      const plan = trainingPlanOf(file, a.id);
      if (!plan.days.length) throw new ToolError('This plan has no workouts yet.');
      if (!a.from === !a.race_day) throw new ToolError('Give from or race_day.');
      const today = todayDay();
      const start = a.race_day ? startForEnd(a.race_day, plan.weeks) : mondayOfDay(a.from!);
      if (dayAfter(start, plan.weeks * 7 - 1) < today) throw new ToolError('All of these weeks are gone by.');
      const over = appliedWithin(file, start, plan.weeks);
      const names = over.map((x) => file.plans.find((p) => p.id === x.plan)?.name ?? 'a plan').join(', ');
      if (over.length && !a.replace) throw new ToolError(`These weeks have ${names} applied. Pass replace: true to take its workouts off from ${start > today ? start : today} on and put this plan in their place.`);
      // What was planned for the days gone by stays, and nothing new is planned on them.
      const cleared = over.reduce((f, x) => unapplyPlan(f, x.id, start > today ? start : today), file);
      const { file: next, applied } = applyPlan(cleared, plan.id, start, a.race_day);
      const schedule = next.schedule.filter((p) => p.applied !== applied!.id || p.day >= today);
      const put = schedule.filter((p) => p.applied === applied!.id).length;
      const past = next.schedule.length - schedule.length;
      return { file: { ...next, schedule }, summary: `${plan.name} applied from ${start}${over.length ? `, in place of ${names}` : ''}`, result: kept({ applied: applied!.id, from: start, workouts: put, left_out_gone_by: past || null }) };
    }),
  }),
  tool({
    name: 'remove_applied_plan', title: 'Take an applied plan off the calendar', kind: 'destructive',
    description: 'Takes the workouts of an applied plan off the calendar from today on; the days gone by and the plan itself stay.',
    input: { applied: z.string().describe('the id under applied in get_plan') },
    run: (ws, a) => change(ws, 'remove_applied_plan', async (file) => {
      const x = file.applied.find((y) => y.id === a.applied);
      if (!x) throw new ToolError(`No applied plan ${a.applied}: get_plan gives them.`);
      return { file: unapplyPlan(file, x.id, todayDay()), summary: `${file.plans.find((p) => p.id === x.plan)?.name ?? 'A plan'} taken off the calendar from ${todayDay()}` };
    }),
  }),
];
