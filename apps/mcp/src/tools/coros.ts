import { z } from 'zod';
import {
  COROS_STATE_WORDS, IMPORT_PARTS, PLAN_PROBLEM_WORDS, corosState, exportText, fetchCorosRuns, importFromCoros, readCorosRecord, sendPlan, sendPlanned, sendWorkout, takeTheirs, waitingForCoros,
  type PlanExportReport,
} from '@isostride/core/coros';
import { importFolder } from '@isostride/core/pipeline';
import { readPlan, todayDay, writePlan, type PlanFile } from '@isostride/core/plan';
import { remembered } from '../coros';
import { day, tool } from '../tool';
import { kept } from '../words';
import { COROS_OFF, ToolError, type Workspace } from '../workspace';
import { reportOf } from './data';

/**
 * Keeps where COROS put what was sent, on the plan as it is now: the runner may have changed it in the app meanwhile.
 * No change for undo: it would forget that COROS has the workouts, and the next sending would put them there twice.
 */
const keepSent = (ws: Workspace, before: PlanFile, sent: PlanFile) => ws.job(async () => {
  const now = await readPlan(ws.folder);
  // What the sending left alone is the same object as before.
  const planned = new Map(sent.schedule.filter((p) => !before.schedule.includes(p)).map((p) => [p.id, p.workout.coros]));
  const library = new Map(sent.library.filter((w) => !before.library.includes(w)).map((w) => [w.id, w.coros]));
  const plans = new Map(sent.plans.filter((p) => !before.plans.includes(p)).map((p) => [p.id, p.coros]));
  await writePlan(ws.folder, {
    ...now,
    schedule: now.schedule.map((p) => (planned.get(p.id) ? { ...p, workout: { ...p.workout, coros: planned.get(p.id) } } : p)),
    library: now.library.map((w) => (library.get(w.id) ? { ...w, coros: library.get(w.id) } : w)),
    plans: now.plans.map((p) => (plans.get(p.id) ? { ...p, coros: plans.get(p.id) } : p)),
  });
});

const ids = (what: string) => z.union([z.literal('all'), z.array(z.string()).min(1).max(100)]).optional().describe(what);

export const corosTools = [
  tool({
    name: 'get_coros', title: 'COROS', kind: 'read',
    description: 'Whether a COROS account is connected to this server, when its runs and plan were last read, and what waits to be sent: planned workouts and workouts of the library COROS has not got as they are here. Nothing is asked of COROS.',
    input: {},
    run: async (ws) => {
      if (!ws.hasCoros) return COROS_OFF;
      const [status, record, plan] = [await ws.coros().status(), await readCorosRecord(ws.folder), await readPlan(ws.folder)];
      const waits = waitingForCoros(plan, todayDay());
      return kept({
        ...status, runs_fetched_up_to: record.since, plan_imported: plan.imported,
        planned_to_send: waits.planned.map((p) => kept({ id: p.id, day: p.day, name: p.workout.name, state: COROS_STATE_WORDS[corosState(p.workout)], moved_from: p.workout.coros?.date && p.workout.coros.date !== p.day ? p.workout.coros.date : null })),
        library_to_send: waits.library.map((w) => ({ id: w.id, name: w.name, state: COROS_STATE_WORDS[corosState(w)] })),
      });
    },
  }),
  tool({
    name: 'connect_coros', title: 'Connect COROS', kind: 'change', outside: true,
    description: 'Starts the sign-in to the runner\'s COROS account and gives the address to open in a browser on this computer; they sign in and allow IsoStride on COROS\'s own page, within ten minutes. get_coros tells when it is done. Never ask the runner for their COROS password.',
    input: {},
    run: async (ws) => ({ open: await ws.coros().signIn(), next: 'Give the runner this address to open on this computer. Once they have signed in, get_coros shows it connected.' }),
  }),
  tool({
    name: 'disconnect_coros', title: 'Disconnect COROS', kind: 'destructive', outside: true,
    description: 'Lets go of the COROS account of this server; connecting again takes the runner\'s sign-in. The runs and the plan brought from COROS stay. The app\'s own connection is not touched.',
    input: {},
    run: async (ws) => ((await ws.coros().signOut()) ? 'COROS disconnected. The runs and the plan brought from it stay.' : 'COROS was not connected.'),
  }),
  tool({
    name: 'fetch_coros_runs', title: 'Fetch runs from COROS', kind: 'change', outside: true,
    description: 'Brings the runs the folder has not got from COROS (the last 30 days at first, then since the last fetch) and imports them. COROS gives at most 50 files a day; what is left comes with the next fetch. Not undone by undo.',
    input: {},
    run: (ws) => ws.job(() => ws.coros().with(async (call) => {
      const report = await fetchCorosRuns(ws.folder, call, { download: ws.coros().download });
      const imported = report.files.length ? reportOf(await importFolder(ws.folder)) : {};
      return kept({ fetched: report.files.length, left: report.missing - report.files.length || null, ...imported, stopped_by_coros: report.stopped });
    })),
  }),
  tool({
    name: 'import_coros_plan', title: 'Import the plan from COROS', kind: 'destructive', outside: true,
    description: 'Brings the planned workouts of COROS\'s calendar (four weeks back to 90 days ahead) into the plan, and on request its library of workouts and its plans. What changed here since stays as it is here; what COROS no longer has goes. What changed on both sides is listed under changed_on_both: ask the runner, then call again with the ids to take COROS\'s version of. Undone by undo.',
    input: {
      parts: z.array(z.enum(IMPORT_PARTS as unknown as [string, ...string[]])).min(1).optional().describe('schedule alone by default; the library and the plans are read workout by workout and take a while'),
      take_coros_version: z.array(z.string()).max(200).optional().describe('ids from changed_on_both: COROS\'s version replaces the one here'),
    },
    run: (ws, a) => ws.coros().with(async (ask) => {
      const call = remembered(ask);
      const opts = { today: todayDay(), parts: (a.parts ?? ['schedule']) as typeof IMPORT_PARTS };
      // COROS is asked first, with the folder free for the app; what it said is then put into the plan as it stands at that moment.
      await importFromCoros(await readPlan(ws.folder), call, opts);
      return ws.change('import_coros_plan', async (folder) => {
        const { file, report } = await importFromCoros(await readPlan(folder), call, opts);
        const take = new Set(a.take_coros_version ?? []);
        const unknown = [...take].filter((id) => !report.conflicts.some((c) => c.id === id));
        if (unknown.length) throw new ToolError(`Not changed on both sides: ${unknown.join(', ')}. Nothing was imported; leave these ids out.`);
        await writePlan(folder, report.conflicts.filter((c) => take.has(c.id)).reduce(takeTheirs, file));
        return {
          summary: `Imported the plan from COROS: ${report.scheduled} on the calendar, ${report.library} in the library, ${report.plans} plans`, refresh: null,
          result: kept({
            kept_as_here: report.kept - take.size || null, removed: report.removed || null, stopped_by_coros: report.stopped,
            changed_on_both: report.conflicts.filter((c) => !take.has(c.id)).map((c) => ({ id: c.id, name: c.name, ...(c.kind === 'scheduled' ? { day: c.day } : { in: c.kind === 'plan' ? 'the plans' : 'the library' }) })),
          }),
        };
      });
    }),
  }),
  tool({
    name: 'send_to_coros', title: 'Send to COROS', kind: 'destructive', outside: true,
    description: 'Sends workouts to the runner\'s COROS account, and so to their watch: planned ones onto their days (today to 90 days ahead), ones of the library, or a whole training plan from a start day. One sent before is changed there. undo does not take a sending back and COROS\'s tools cannot remove one: show the runner what will go (get_coros) and have their word first.',
    input: {
      planned: ids('planned workouts by their ids, or all that wait'), workouts: ids('workouts of the library by their ids, or all that wait'),
      training_plan: z.object({ id: z.string(), start: day.describe('today or within 14 days') }).strict().optional().describe('a training plan of 4 to 16 weeks, made a plan of COROS'),
    },
    run: (ws, a) => {
      if (!a.planned && !a.workouts && !a.training_plan) throw new ToolError('Say what to send: planned, workouts or training_plan.');
      return ws.coros().with(async (call) => {
        const today = todayDay();
        let file = await readPlan(ws.folder);
        const waits = waitingForCoros(file, today);
        const named = (given: 'all' | string[] | undefined, all: { id: string }[], there: { id: string }[], what: string) => {
          if (given === 'all') return all.map((x) => x.id);
          const none = (given ?? []).filter((id) => !there.some((x) => x.id === id));
          if (none.length) throw new ToolError(`No ${what} ${none.join(', ')}: get_plan gives them. Nothing was sent.`);
          return given ?? [];
        };
        const planned = named(a.planned, waits.planned, file.schedule, 'planned workout');
        const workouts = named(a.workouts, waits.library, file.library, 'workout of the library');
        const plan = a.training_plan;
        if (plan) named([plan.id], [], file.plans, 'training plan');
        const said: string[] = [];
        let stopped = false;
        const did = async (r: { file: PlanFile; report: PlanExportReport }) => {
          const before = file;
          file = r.file;
          said.push(exportText(r.report));
          stopped = !!r.report.stopped;
          if (r.report.sent || r.report.updated) await keepSent(ws, before, file);
        };
        if (planned.length) await did(await sendPlanned(file, planned, call, today));
        for (const id of workouts) if (!stopped) await did(await sendWorkout(file, id, call));
        if (plan && !stopped) {
          const r = await sendPlan(file, plan.id, plan.start, call, today);
          if (r.problems.length) said.push(`The plan was not sent. ${r.problems.map((p) => PLAN_PROBLEM_WORDS[p]).join(' ')}`);
          else await did(r);
        }
        return said.join(' ') || 'Nothing waits to be sent: COROS has it all as it is here.';
      });
    },
  }),
];
