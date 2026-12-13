import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { weekContext, weekFigures } from '@isostride/core/dashboard';
import { filesToImport, fitDirectory, joinPath, listFitFiles, readManifest, readNewRuns } from '@isostride/core/fs';
import { APP_VERSION } from '@isostride/core/kernel';
import { addedRuns, importFolder, recomputeEverything } from '@isostride/core/pipeline';
import { addDays, readDayNotes, valuesOn } from '@isostride/core/settings';
import { dayAfter, plannedOn, readPlan, nextRace, todayDay } from '@isostride/core/plan';
import { readChanges } from '../changes';
import { tool } from '../tool';
import { clock, formRow, kept, plannedRow, round, runRow } from '../words';
import { ToolError, dayOfRun } from '../workspace';

export const reportOf = (r: Awaited<ReturnType<typeof importFolder>>) => kept({
  imported: r.imported, duplicates: r.duplicates || null, errors: r.errors || null,
  not_imported: r.outcomes.filter((o) => o.status === 'error').slice(0, 20).map((o) => ({ file: o.file, why: 'reason' in o ? o.reason : undefined })),
  new_runs: addedRuns(r).slice(0, 50),
});

export const dataTools = [
  tool({
    name: 'get_overview', title: 'Overview', kind: 'read',
    description: 'Start here: the state of the data folder, this week\'s running, the form today, today\'s and tomorrow\'s plan, the notes of the last days, the latest runs, and files waiting to be imported.',
    input: {},
    run: async (ws) => {
      const today = todayDay();
      const [manifest, files, runs, settings, plan, notes, fresh] = await Promise.all([readManifest(ws.folder), filesToImport(ws.folder), ws.runs(), ws.settings(), readPlan(ws.folder), readDayNotes(ws.folder), readNewRuns(ws.folder)]);
      const anchors = await ws.anchors(settings);
      const week = weekFigures(runs, new Date());
      const context = weekContext(runs, new Date());
      const days = await ws.formDays(settings);
      const values = valuesOn(settings, today);
      const latest = [...runs].sort((a, b) => b.startTime.localeCompare(a.startTime));
      return kept({
        today, folder: ws.folder.name, server: APP_VERSION,
        data: kept({
          runs: runs.length, from: latest.length ? dayOfRun(latest[latest.length - 1]) : null, to: latest.length ? dayOfRun(latest[0]) : null,
          waiting: files.unseen.length ? `${files.unseen.length} FIT files not imported yet: import_runs` : null,
          failed: files.failed.length ? `${files.failed.length} FIT files that could not be read: import_runs tries them again` : null,
          outdated: files.outdated ? 'Computed by an earlier version: recompute builds it again' : null,
          empty: manifest ? null : 'This folder was never imported. With FIT files in it, import_runs reads them.',
        }),
        this_week: { km: round(week.km, 1), runs: week.runs, time: clock(week.time), km_by_day_from_monday: week.byDay.map((v) => round(v, 1)), last_week_by_this_day_km: round(context.lastWeekToDateKm, 1), mean_of_the_weeks_before_km: round(context.averageKm, 1) },
        form: formRow(days[days.length - 1] ?? null),
        runner: kept({ resting_hr: values.restHr, max_hr: values.maxHr, lactate_threshold_hr: values.lthr, weight_kg: values.weight, threshold_pace_s_per_km: values.thresholdPace, critical_power_w: values.thresholdPower }),
        plan: kept({ today: plannedOn(plan, today).map((p) => plannedRow(p, anchors)), tomorrow: plannedOn(plan, dayAfter(today, 1)).map((p) => plannedRow(p, anchors)), next_race: nextRace(plan, today) }),
        notes_of_days: Object.fromEntries(Object.entries(notes).filter(([d]) => d >= addDays(today, -14))),
        new_runs: fresh, latest_runs: latest.slice(0, 5).map(runRow),
      });
    },
  }),
  tool({
    name: 'import_runs', title: 'Import runs', kind: 'change',
    description: 'Imports the FIT files of the folder not read yet. Files from elsewhere on this computer (an export of a watch) are copied into the folder first. An import is not undone by undo.',
    input: { copy_from: z.array(z.string()).max(1000).optional().describe('absolute paths of .fit files, or of folders of them, to copy into the data folder first') },
    run: (ws, a) => ws.job(async () => {
      const dir = await fitDirectory(ws.folder);
      const there = new Set((await listFitFiles(ws.folder)).map((f) => path.posix.basename(f).toLowerCase()));
      const [copied, skipped]: [string[], string[]] = [[], []];
      for (const from of a.copy_from ?? []) {
        if (!path.isAbsolute(from)) throw new ToolError(`Not an absolute path: ${from}`);
        const stat = await fs.stat(from).catch(() => { throw new ToolError(`Nothing at ${from}`); });
        const files = stat.isDirectory() ? (await fs.readdir(from)).map((n) => path.join(from, n)) : [from];
        for (const f of files.filter((x) => x.toLowerCase().endsWith('.fit'))) {
          const name = path.basename(f);
          if (there.has(name.toLowerCase())) { skipped.push(name); continue; }
          await ws.folder.writeBytes(joinPath(dir, name), new Uint8Array(await fs.readFile(f)));
          there.add(name.toLowerCase());
          copied.push(name);
        }
        if (!stat.isDirectory() && !from.toLowerCase().endsWith('.fit')) throw new ToolError(`Not a FIT file: ${from}`);
      }
      return kept({ ...(a.copy_from ? { copied: copied.length, already_there: skipped.length } : {}), ...reportOf(await importFolder(ws.folder)) });
    }),
  }),
  tool({
    name: 'recompute', title: 'Recompute everything', kind: 'change',
    description: 'Builds everything computed again from the FIT files: needed after an update of IsoStride, or when the data looks wrong. Takes a while with many runs. What the runner entered stays.',
    input: {},
    run: (ws) => ws.job(async () => reportOf(await recomputeEverything(ws.folder))),
  }),
  tool({
    name: 'list_changes', title: 'Changes made by this server', kind: 'read',
    description: 'What was changed through this server, the latest first, each with its id for undo. Changes made in the app are not among them.',
    input: { limit: z.number().int().min(1).max(100).optional().describe('20 by default') },
    run: async (ws, a) => (await readChanges(ws.folder, a.limit ?? 20)).map((c) => kept({ id: c.id, at: c.at, tool: c.tool, what: c.summary, files: c.files.map((f) => path.posix.basename(f.path)), undone_by: c.undoneBy, undoes: c.undoes })),
  }),
  tool({
    name: 'undo', title: 'Undo a change', kind: 'destructive',
    description: 'Takes back a change made through this server: the latest that stands, or the one named. An undo can itself be undone by its id. Refuses when the same file was changed since, unless forced.',
    input: { change: z.string().optional().describe('its id, from list_changes'), force: z.boolean().optional().describe('take the later changes of the same files away too') },
    run: (ws, a) => ws.undo(a.change, a.force),
  }),
];
