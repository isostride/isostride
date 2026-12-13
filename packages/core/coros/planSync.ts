import {
  PHASES, courseProblems, dayAfter, daysBetween, fromCourse, isStructured, mondayOfDay, newId, sportOf, sumOf, toCourse,
  type Course, type CorosRef, type Phase, type PlanDay, type PlanFile, type Planned, type TrainingPlan, type Workout,
} from '@isostride/core/plan';
import type { CallTool, ToolAnswer } from './mcp';
import { idIn, nextCursor, readCourses, readPlanDetails, readPlanLibrary, readSchedule, readWorkoutLibrary, type CorosScheduled, type FoundCourse } from './planText';

/**
 * The planner with COROS through its MCP server, both ways (import and export, as the runner asked):
 * - import: the workouts on COROS's schedule (four weeks back, 90 days ahead), the library of workouts and the
 *   plans, each with its steps, into the planner's file. What is changed here since it came from COROS (or was
 *   sent there) is kept as it is here; what COROS no longer has, and was not changed here, goes.
 * - export: a planned workout onto its day on COROS, a workout into COROS's library, a plan of weeks as a plan
 *   of COROS from a start day; a workout sent and changed here is changed there.
 * COROS's tools cannot move or remove a workout on its schedule: a workout moved here is made anew on its new
 * day, and the runner is told to remove the old one in the COROS app.
 */

const compact = (day: string) => day.replace(/-/g, '');
/** How far back the import reads the schedule, days (the model's choice: four weeks, the plan against what was run). */
export const IMPORT_BACK_DAYS = 28;
/** How far ahead COROS takes a workout on its schedule, days (its rule). */
export const COROS_AHEAD_DAYS = 90;
/** The longest window COROS gives a plan's days in, days (its rule). */
const PLAN_WINDOW = 28;
/** The most a plan of COROS may start after today, days, and its length in weeks (its rules). */
export const PLAN_START_WITHIN = 14;
export const PLAN_WEEKS: [number, number] = [4, 16];

/** Where a workout of the schedule is on COROS: its day, its plan, its id on the day. */
const keyOf = (r: { date?: string; planId?: string | null; idInPlan?: string }) => `${r.date}:${r.planId ?? '-'}:${r.idInPlan}`;
/** A workout is as COROS has it when its fingerprint is the one it came with or was sent with. */
const unchanged = (w: Workout) => !!w.coros && sumOf(w) === w.coros.sum;

/** COROS's own estimate of a workout, as far as it gave one. */
const figures = (f: { seconds: number | null; metres: number | null; load: number | null }) => ({
  ...(f.seconds ? { seconds: f.seconds } : {}), ...(f.metres ? { metres: f.metres } : {}), ...(f.load ? { load: f.load } : {}),
});

/** A workout of COROS as the planner's: its steps from its course, or without one (a sport whose steps COROS's tools do not give) its name and sport. */
function corosWorkout(course: Course | null, name: string, ref: Omit<CorosRef, 'sum'>, sport = '', overview = ''): Workout {
  const w: Workout = course ? fromCourse(course, newId('w')) : { id: newId('w'), name, description: overview, sport: sportOf(null, sport || name), sections: [] };
  if (!w.name) w.name = name;
  return { ...w, coros: { ...ref, sum: sumOf(w) } };
}

/**
 * A workout or a plan changed here and on COROS since it was last as one (a conflict, with a choice to take
 * COROS's version): kept as it is here by the import, COROS's version with it to take.
 */
export type PlanConflict =
  | { kind: 'scheduled'; id: string; name: string; day: string; theirs: Workout }
  | { kind: 'library'; id: string; name: string; theirs: Workout }
  | { kind: 'plan'; id: string; name: string; theirs: TrainingPlan };

/** The file with COROS's version of what changed on both sides taken in place of this one (its id and, for a day, its place kept). */
export function takeTheirs(file: PlanFile, c: PlanConflict): PlanFile {
  if (c.kind === 'scheduled') {
    return { ...file, schedule: file.schedule.map((p) => (p.id === c.id ? { ...p, day: c.day, workout: { ...c.theirs, id: p.workout.id } } : p)).sort((a, b) => a.day.localeCompare(b.day)) };
  }
  if (c.kind === 'library') return { ...file, library: file.library.map((w) => (w.id === c.id ? { ...c.theirs, id: w.id } : w)) };
  return { ...file, plans: file.plans.map((p) => (p.id === c.id ? { ...c.theirs, id: p.id } : p)) };
}

export interface PlanImportReport {
  scheduled: number;
  library: number;
  plans: number;
  /** changed here since COROS's, kept as they are here */
  kept: number;
  /** of those, the ones COROS changed too */
  conflicts: PlanConflict[];
  /** gone from COROS, not changed here: removed */
  removed: number;
  /** COROS's words when a tool refused, else null */
  stopped: string | null;
}

async function ask(call: CallTool, name: string, args: Record<string, unknown>, report: { stopped: string | null }): Promise<string | null> {
  const a = await call(name, args);
  if (a.isError) { report.stopped ??= a.text; return null; }
  return a.text;
}

/** What a tool says of the days between two, asked in COROS's windows of four weeks; the reading stops at a refusal. */
async function inWindows<T>(from: string, to: string, ask1: (a: string, b: string) => Promise<string | null>, read: (text: string) => T[]): Promise<T[]> {
  const out: T[] = [];
  for (let a = from; a <= to; a = dayAfter(a, PLAN_WINDOW)) {
    const end = dayAfter(a, PLAN_WINDOW - 1);
    const text = await ask1(compact(a), compact(end < to ? end : to));
    if (text === null) break;
    out.push(...read(text));
  }
  return out;
}

/** The courses of a plan's days between two days. */
const planCourses = (call: CallTool, planId: string, from: string, to: string, report: { stopped: string | null }): Promise<FoundCourse[]> =>
  inWindows(from, to, (a, b) => ask(call, 'queryTrainingPlanDetails', { planId, startDay: a, endDay: b }, report), readCourses);

/** The schedule of COROS between two days. */
const schedule = (call: CallTool, from: string, to: string, report: { stopped: string | null }): Promise<CorosScheduled[]> =>
  inWindows(from, to, (a, b) => ask(call, 'queryTrainingSchedule', { startDate: a, endDate: b }, report), readSchedule);

const phaseOf = (name: string): Phase => PHASES.find((p) => p === name.toLowerCase()) ?? 'base'; // i18n-ignore: ids, not texts

/** Imports the schedule, the library and the plans of COROS into the planner's file; see the top of this file. */
/** What an import reads of COROS: its calendar, its library of workouts, its plans. */
export type ImportPart = 'schedule' | 'library' | 'plans';
export const IMPORT_PARTS: readonly ImportPart[] = ['schedule', 'library', 'plans'];

export async function importFromCoros(file: PlanFile, call: CallTool, opts: { today: string; progress?: (what: ImportPart, done: number, total: number) => void; parts?: readonly ImportPart[] }): Promise<{ file: PlanFile; report: PlanImportReport }> {
  const parts = new Set(opts.parts ?? IMPORT_PARTS);
  const report: PlanImportReport = { scheduled: 0, library: 0, plans: 0, kept: 0, conflicts: [], removed: 0, stopped: null };
  const from = dayAfter(opts.today, -IMPORT_BACK_DAYS);
  const to = dayAfter(opts.today, COROS_AHEAD_DAYS);
  let out: PlanFile = { ...file, schedule: [...file.schedule], library: [...file.library], plans: [...file.plans] };

  // The schedule: each workout with its steps (a workout of its own asked alone, a plan's read with its days).
  const listed = parts.has('schedule') ? await schedule(call, from, to, report) : [];
  const ofPlans = new Map<string, FoundCourse[]>();
  for (const planId of new Set(listed.map((s) => s.planId).filter((p): p is string => !!p))) {
    const days = listed.filter((s) => s.planId === planId).map((s) => s.date).sort();
    ofPlans.set(planId, await planCourses(call, planId, days[0], days.at(-1)!, report));
  }
  const seen = new Set<string>();
  for (const [i, s] of listed.entries()) {
    opts.progress?.('schedule', i, listed.length);
    let course: Course | null = null;
    if (s.planId) {
      const onDay = (ofPlans.get(s.planId) ?? []).filter((c) => c.date === s.date);
      course = (onDay.find((c) => c.course.courseName === s.name) ?? onDay[0])?.course ?? null;
    } else {
      const text = await ask(call, 'queryScheduledWorkoutDetails', { date: compact(s.date), idInPlan: s.idInPlan }, report);
      course = text ? readCourses(text)[0]?.course ?? null : null;
    }
    const ref = { date: s.date, idInPlan: s.idInPlan, ...(s.planId ? { planId: s.planId } : {}), ...figures(s) };
    const incoming = corosWorkout(course, s.name, ref);
    const key = keyOf(ref);
    seen.add(key);
    const at = out.schedule.findIndex((p) => p.workout.coros && keyOf(p.workout.coros) === key);
    if (at >= 0) {
      const local = out.schedule[at];
      if (unchanged(local.workout) && local.day === s.date) out.schedule[at] = { ...local, workout: { ...incoming, id: local.workout.id } };
      else {
        report.kept++;
        if (incoming.coros!.sum !== local.workout.coros!.sum) report.conflicts.push({ kind: 'scheduled', id: local.id, name: local.workout.name, day: s.date, theirs: incoming });
      }
    } else {
      // One made here and sent, or put on the day by a plan sent: the same workout on the same day, linked, not twice.
      const twin = out.schedule.findIndex((p) => !p.workout.coros && p.day === s.date && (sumOf({ ...p.workout, id: '' }) === sumOf({ ...incoming, id: '' }) || p.workout.name.trim() === s.name.trim()));
      if (twin >= 0) out.schedule[twin] = { ...out.schedule[twin], workout: { ...out.schedule[twin].workout, coros: { ...ref, sum: sumOf(out.schedule[twin].workout) } } };
      else out.schedule.push({ id: newId('p'), day: s.date, workout: incoming });
    }
    report.scheduled++;
  }
  // Gone from COROS's schedule within the days read, and not changed here: gone here too (a schedule read short removes nothing).
  if (parts.has('schedule') && !report.stopped) {
    const before = out.schedule.length;
    out.schedule = out.schedule.filter((p) => !(p.workout.coros?.idInPlan && p.workout.coros.date! >= from && p.workout.coros.date! <= to && !seen.has(keyOf(p.workout.coros)) && unchanged(p.workout) && p.day === p.workout.coros.date));
    report.removed += before - out.schedule.length;
  }
  out.schedule.sort((a, b) => a.day.localeCompare(b.day));

  // The library of workouts, each with its steps.
  const libText = parts.has('library') ? await ask(call, 'queryWorkoutLibrary', {}, report) : null;
  const lib = libText ? readWorkoutLibrary(libText) : [];
  for (const [i, l] of lib.entries()) {
    opts.progress?.('library', i, lib.length);
    const text = await ask(call, 'queryWorkoutDetails', { workoutId: l.workoutId }, report);
    const course = text ? readCourses(text)[0]?.course ?? null : null;
    const incoming = corosWorkout(course, l.name, { workoutId: l.workoutId, ...figures(l) }, l.sport, l.overview);
    const at = out.library.findIndex((w) => w.coros?.workoutId === l.workoutId);
    if (at < 0) out.library.push(incoming);
    else if (unchanged(out.library[at])) out.library[at] = { ...incoming, id: out.library[at].id };
    else {
      report.kept++;
      if (incoming.coros!.sum !== out.library[at].coros!.sum) report.conflicts.push({ kind: 'library', id: out.library[at].id, name: out.library[at].name, theirs: incoming });
    }
    report.library++;
  }

  // The plans, with their days and phases: the library's record of each and the one in progress on dates (the
  // runner may have changed it since: on 8 Dec 2026 a runner's had 8 weeks in the library and 16 in progress), a
  // finished run of a plan only when its library's record is gone.
  const records = [];
  for (let cursor: string | null = null, first = parts.has('plans'); first || cursor; first = false) {
    const text = await ask(call, 'queryTrainingPlanLibrary', { statusList: [0, 1, 2], ...(cursor ? { cursor } : {}) }, report);
    if (text === null) break;
    records.push(...readPlanLibrary(text));
    cursor = nextCursor(text);
  }
  const names = new Set(records.filter((r) => r.role === 'library').map((r) => r.name));
  const chosen = records.filter((r) => r.role === 'library' || /progress/i.test(r.status) || !names.has(r.name));
  for (const [i, r] of chosen.entries()) {
    opts.progress?.('plans', i, chosen.length);
    const text = await ask(call, 'queryTrainingPlanDetails', { planId: r.planId }, report);
    if (text === null) continue;
    const d = readPlanDetails(text);
    const courses = r.start && r.end ? await planCourses(call, r.planId, r.start, r.end, report) : d.courses;
    // A plan on dates may start on any weekday: its days counted from the Monday of its first week.
    const offset = r.start ? daysBetween(mondayOfDay(r.start), r.start) : 0;
    const weeks = Math.max(1, d.weeks ?? r.weeks ?? Math.ceil((Math.max(0, ...courses.map((c) => c.dayNo ?? 0)) + offset + 1) / 7));
    const days = new Map<number, Workout[]>();
    for (const c of courses) {
      if (c.dayNo === null || c.course.sportType === 4) continue;
      const day = c.dayNo + offset;
      days.set(day, [...(days.get(day) ?? []), corosWorkout(c.course, c.course.courseName, {})].map((w) => ({ ...w, coros: undefined })));
    }
    const plan: TrainingPlan = {
      id: newId('plan'), name: d.name || r.name, overview: d.overview || r.overview, weeks,
      phases: d.phases.map((p) => ({ phase: phaseOf(p.name), weeks: p.weeks })),
      days: [...days.entries()].sort((a, b) => a[0] - b[0]).map(([day, workouts]): PlanDay => ({ day, workouts })),
    };
    plan.coros = { planId: r.planId, sum: planSum(plan), ...(r.start ? { start: r.start } : {}), status: r.status };
    const at = out.plans.findIndex((p) => p.coros?.planId === r.planId);
    if (at < 0) out.plans.push(plan);
    else if (planSum(out.plans[at]) === out.plans[at].coros!.sum) out.plans[at] = { ...plan, id: out.plans[at].id };
    else {
      report.kept++;
      if (plan.coros!.sum !== out.plans[at].coros!.sum) report.conflicts.push({ kind: 'plan', id: out.plans[at].id, name: out.plans[at].name, theirs: plan });
    }
    report.plans++;
  }
  out = { ...out, imported: new Date().toISOString() };
  return { file: out, report };
}

/** A fingerprint of a plan: its name, overview, weeks, phases and every day's workouts. */
export function planSum(p: TrainingPlan): string {
  return sumOf({ id: '', name: p.name, description: `${p.overview}|${p.weeks}|${JSON.stringify(p.phases)}|${p.days.map((d) => `${d.day}:${d.workouts.map(sumOf).join(',')}`).join(';')}`, sport: 'other', sections: [] });
}

/** Why a workout was not sent. */
export type SkipReason = 'sport' | 'invalid' | 'past' | 'far' | 'plan' | 'same';
export interface PlanExportReport {
  /** made on COROS */
  sent: number;
  /** changed on COROS */
  updated: number;
  /** moved here: made anew on their day, the old one to be removed in the COROS app */
  moved: { name: string; from: string; to: string }[];
  skipped: { name: string; day?: string; reason: SkipReason }[];
  stopped: string | null;
}

const emptyExport = (): PlanExportReport => ({ sent: 0, updated: 0, moved: [], skipped: [], stopped: null });

/** What may go to COROS: the planned workouts from today to as far as COROS takes them, of a sport with steps, not of a plan of COROS's, not there as they are on their day (one moved here waits too); and the library's. */
export const waitingForCoros = (file: PlanFile, today: string): { planned: Planned[]; library: Workout[] } => ({
  planned: file.schedule.filter((p) => p.day >= today && daysBetween(today, p.day) <= COROS_AHEAD_DAYS && isStructured(p.workout.sport) && !p.workout.coros?.planId && !(unchanged(p.workout) && p.workout.coros!.date === p.day)),
  library: file.library.filter((w) => isStructured(w.sport) && !unchanged(w)),
});

/** Sends planned workouts onto their days on COROS; see the top of this file. */
export async function sendPlanned(file: PlanFile, ids: string[], call: CallTool, today: string): Promise<{ file: PlanFile; report: PlanExportReport }> {
  const report = emptyExport();
  const schedule = [...file.schedule];
  for (const id of ids) {
    const at = schedule.findIndex((p) => p.id === id);
    if (at < 0) continue;
    const p: Planned = schedule[at];
    const w = p.workout;
    const skip = (reason: SkipReason) => report.skipped.push({ name: w.name, day: p.day, reason });
    if (!isStructured(w.sport)) { skip('sport'); continue; }
    if (courseProblems(w).length) { skip('invalid'); continue; }
    if (w.coros && unchanged(w) && p.day === w.coros.date) { skip('same'); continue; }
    if (p.day < today) { skip('past'); continue; }
    if (daysBetween(today, p.day) > COROS_AHEAD_DAYS) { skip('far'); continue; }
    if (w.coros?.planId) { skip('plan'); continue; }
    const course = toCourse(w);
    const update = !!w.coros?.idInPlan && w.coros.date === p.day;
    let answer: ToolAnswer;
    try {
      answer = update
        ? await call('updateScheduledWorkout', { date: compact(p.day), idInPlan: w.coros!.idInPlan, course })
        : await call('createScheduledWorkout', { date: compact(p.day), course });
    } catch (e) {
      // COROS gone in the middle: what was sent is kept as sent, or the next sending would put it there twice.
      if (!report.sent && !report.updated) throw e;
      report.stopped = e instanceof Error ? e.message : String(e);
      break;
    }
    if (answer.isError) { report.stopped = answer.text; break; }
    if (update) report.updated++;
    else {
      if (w.coros?.date) report.moved.push({ name: w.name, from: w.coros.date, to: p.day });
      report.sent++;
    }
    const idInPlan = idIn(answer.text, 'idInPlan') ?? w.coros?.idInPlan;
    schedule[at] = { ...p, workout: { ...w, coros: { date: p.day, ...(idInPlan ? { idInPlan } : {}), sum: sumOf(w) } } };
  }
  return { file: { ...file, schedule }, report };
}

/** Sends a workout of the library into COROS's library: made there, or changed when it was sent before. */
export async function sendWorkout(file: PlanFile, id: string, call: CallTool): Promise<{ file: PlanFile; report: PlanExportReport }> {
  const report = emptyExport();
  const w = file.library.find((x) => x.id === id);
  if (!w) return { file, report };
  const skip = (reason: SkipReason) => ({ file, report: { ...report, skipped: [{ name: w.name, reason }] } });
  if (!isStructured(w.sport)) return skip('sport');
  if (courseProblems(w).length) return skip('invalid');
  if (w.coros?.workoutId && unchanged(w)) return skip('same');
  const course = toCourse(w);
  const answer = w.coros?.workoutId ? await call('updateWorkoutDetails', { workoutId: w.coros.workoutId, course }) : await call('createSingleWorkout', { course });
  if (answer.isError) return { file, report: { ...report, stopped: answer.text } };
  if (w.coros?.workoutId) report.updated++; else report.sent++;
  const workoutId = idIn(answer.text, 'Workout ID') ?? w.coros?.workoutId;
  const library = file.library.map((x) => (x.id === id ? { ...w, coros: { ...(workoutId ? { workoutId } : {}), sum: sumOf(w) } } : x));
  return { file: { ...file, library }, report };
}

/** Why a plan cannot go to COROS from a day: its weeks, its start, its last week empty, a workout COROS would refuse. */
export type PlanProblem = 'weeks' | 'start' | 'lastWeek' | 'invalid' | 'empty';

/** The day numbers a plan has on COROS from a start day: its days from the Monday less the days before the start (a first week begun mid-week). */
export function planProblems(plan: TrainingPlan, start: string, today: string): PlanProblem[] {
  const out: PlanProblem[] = [];
  if (plan.weeks < PLAN_WEEKS[0] || plan.weeks > PLAN_WEEKS[1]) out.push('weeks');
  const ahead = daysBetween(today, start);
  if (ahead < 0 || ahead > PLAN_START_WITHIN) out.push('start');
  const offset = daysBetween(mondayOfDay(start), start);
  const days = plan.days.filter((d) => d.day >= offset && d.day < plan.weeks * 7 && d.workouts.length);
  if (!days.length) out.push('empty');
  else if (!days.some((d) => d.day >= (plan.weeks - 1) * 7)) out.push('lastWeek');
  if (plan.days.some((d) => d.workouts.some((w) => isStructured(w.sport) && courseProblems(w).length))) out.push('invalid');
  return out;
}

const PHASE_CODE: Record<Phase, number> = { preparation: 1, base: 2, build: 3, peak: 4, race: 5, transition: 6 };
const yyyymmdd = (day: string) => Number(compact(day));

/** The periodization of a plan from a start day as COROS asks for it: the first phase from the start, the others from a Monday, each to a Sunday. */
export function periodization(plan: TrainingPlan, start: string): { phaseType: number; startDate: number; endDate: number; durationWeeks: number }[] {
  const phases = plan.phases.length && plan.phases.reduce((s, p) => s + p.weeks, 0) === plan.weeks ? plan.phases : [{ phase: 'base' as Phase, weeks: plan.weeks }];
  const monday = mondayOfDay(start);
  let week = 0;
  return phases.map((p, i) => {
    const a = i === 0 ? start : dayAfter(monday, week * 7);
    week += p.weeks;
    return { phaseType: PHASE_CODE[p.phase], startDate: yyyymmdd(a), endDate: yyyymmdd(dayAfter(monday, week * 7 - 1)), durationWeeks: p.weeks };
  });
}

/** Sends a plan of weeks to COROS as a plan starting on a day (its days before the start, in a first week begun mid-week, left out). */
export async function sendPlan(file: PlanFile, planId: string, start: string, call: CallTool, today: string): Promise<{ file: PlanFile; report: PlanExportReport; problems: PlanProblem[] }> {
  const report = emptyExport();
  const plan = file.plans.find((p) => p.id === planId);
  if (!plan) return { file, report, problems: [] };
  const problems = planProblems(plan, start, today);
  if (problems.length) return { file, report, problems };
  const offset = daysBetween(mondayOfDay(start), start);
  const courseList = plan.days.filter((d) => d.day >= offset && d.day < plan.weeks * 7).flatMap((d) => d.workouts.filter((w) => isStructured(w.sport)).map((w) => ({ ...toCourse(w), dayNo: d.day - offset })));
  const answer = await call('createTrainingPlan', {
    planInfo: { planName: plan.name.trim().slice(0, 90) || 'Plan', planOverview: (plan.overview.trim() || plan.name.trim() || 'Plan').slice(0, 800), planStartDate: yyyymmdd(start), totalWeeks: plan.weeks }, // i18n-ignore: names COROS needs when the runner gave none
    phaseInfo: { periodization: periodization(plan, start) },
    courseList,
  });
  if (answer.isError) return { file, report: { ...report, stopped: answer.text }, problems };
  report.sent++;
  const corosId = idIn(answer.text, 'Plan ID');
  const plans = file.plans.map((p) => (p.id === planId && corosId ? { ...p, coros: { planId: corosId, sum: planSum(p), start, status: 'In progress' } } : p)); // i18n-ignore: COROS's word for a plan begun
  return { file: { ...file, plans }, report, problems };
}
