import type { BlockInstance, BlockInstancesFile, BlockDefinition } from '@isostride/core/blocks';
import { PATHS, filesToImport, forgetRunFiles, isLocked, keepRunFiles, markOutside, readJson, readManifest, type DataFolder } from '@isostride/core/fs';
import { ALGORITHM_VERSION, dayOfTime, type IndexedRun, type MetricInfo, type RunsIndex } from '@isostride/core/kernel';
import { formSeries, summariesCurrent, type FormDay, type LoadSummary } from '@isostride/core/load';
import { cached, dataStamp, refreshBlocks, refreshContext } from '@isostride/core/pipeline';
import { instancesOf } from '@isostride/core/detection';
import { anchorsOf, recentRuns, todayDay, usualPace, type Anchors } from '@isostride/core/plan';
import { readSettings, valuesOn, type SettingsFile } from '@isostride/core/settings';
import { builderOptions, type BuilderOptions } from '@isostride/core/statistics';
import { RecordingFolder, changedSince, keepChange, latestToUndo, markUndone, putBack, readChange, type Change } from './changes';
import type { CorosAccount } from './coros';
import { withLock } from './lock';

/** What a change asks to be computed again: the runs' context, the segments' efforts, or nothing. */
export type Refresh = 'context' | 'blocks' | null;

/** An error the agent can act on: said as it is, with no stack. */
export class ToolError extends Error {}

export const COROS_OFF = 'COROS is off in the demo: its runner is made up.';

/** How long a reading waits for the runs another program is importing or building again, ms, and how often it looks. */
const WAIT_FOR_RUNS = 20_000;
const LOOK_EVERY = 300;

/** The run files kept in memory between the tools, in values (the app's worker keeps as many). */
const KEEP_VALUES = 12_000_000;

/**
 * The folder as the tools see it: one tool at a time, a change with what it changed kept for the undo, and what is
 * computed from the files the runner entered computed again after it, by the same code as the app's worker.
 */
export class Workspace {
  private turn: Promise<unknown> = Promise.resolve();
  private keptFor: string | null = null;

  constructor(readonly folder: DataFolder, private readonly account: CorosAccount | null = null, private readonly waitForRuns = WAIT_FOR_RUNS) {}

  /** The runner's COROS account; none with the demo, whose runner is made up. */
  get hasCoros(): boolean {
    return !!this.account;
  }
  coros(): CorosAccount {
    if (!this.account) throw new ToolError(COROS_OFF);
    return this.account;
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.turn.then(work);
    this.turn = next.catch(() => undefined);
    return next;
  }

  /** Waits while another program has only a part of the runs written: their count and distance would be given as the whole. */
  private async whole(): Promise<void> {
    const until = Date.now() + this.waitForRuns;
    while (await isLocked(this.folder)) {
      const { unseen, pending } = await filesToImport(this.folder);
      if (!unseen.length && !pending) return;
      if (Date.now() >= until) throw new ToolError(`IsoStride is importing or computing this folder's runs now${unseen.length ? `, ${unseen.length} FIT files still to be read` : ''}: an answer would hold a part of them only. Try again in a moment.`);
      await new Promise((r) => setTimeout(r, LOOK_EVERY));
    }
  }

  /** A reading of the folder. What it computes is kept in derived/cache, so it writes too, but nothing the runner entered. */
  read<T>(work: () => Promise<T>): Promise<T> {
    return this.inTurn(async () => {
      await this.whole();
      // Nothing is written into a folder never imported, not even the stamp: it may be the wrong one.
      const stamp = (await readManifest(this.folder)) ? await dataStamp(this.folder) : null;
      if (stamp !== this.keptFor) { forgetRunFiles(); this.keptFor = stamp; }
      keepRunFiles(KEEP_VALUES);
      return work();
    });
  }

  /** A change of what the runner entered: made at once, kept for the undo, what rests on it computed again. A change that fails leaves the files as they were. */
  change<T>(tool: string, work: (folder: DataFolder) => Promise<{ summary: string; refresh: Refresh; result?: T }>): Promise<{ done: string; change: string | null; result?: T }> {
    return this.inTurn(() => withLock(this.folder, async () => {
      await this.assertOurs();
      const recording = new RecordingFolder(this.folder);
      let made: Awaited<ReturnType<typeof work>>;
      try {
        made = await work(recording);
      } catch (e) {
        await recording.rollBack();
        throw e;
      }
      const files = await recording.changed();
      if (!files.length) return { done: `Nothing to change: ${made.summary}`, change: null, ...(made.result === undefined ? {} : { result: made.result }) };
      const kept = await keepChange(this.folder, { tool, summary: made.summary, files });
      // Said to the app even when the refresh fails: the files did change.
      try { await this.refresh(made.refresh); } finally { await markOutside(this.folder); }
      return { done: made.summary, change: kept.id, ...(made.result === undefined ? {} : { result: made.result }) };
    }));
  }

  /** A job on the folder's FIT files (an import, a rebuild): nothing the runner entered changes. */
  job<T>(work: () => Promise<T>): Promise<T> {
    return this.inTurn(() => withLock(this.folder, async () => {
      await this.assertOurs();
      forgetRunFiles();
      try { return await work(); } finally { await markOutside(this.folder); }
    }));
  }

  /** Takes a change back: the one named, or the latest that stands. */
  undo(id?: string, force = false): Promise<{ done: string; change: string }> {
    return this.inTurn(() => withLock(this.folder, async () => {
      await this.assertOurs();
      const change: Change | null = id ? await readChange(this.folder, id) : await latestToUndo(this.folder);
      if (!change) throw new ToolError(id ? `No change ${id}: list_changes shows those kept.` : 'No change to undo.');
      if (change.undoneBy) throw new ToolError(`${change.id} was undone already, by ${change.undoneBy}. Undo ${change.undoneBy} to make it again.`);
      const since = await changedSince(this.folder, change);
      if (since.length && !force) throw new ToolError(`Changed again since ${change.id}: ${since.join(', ')}. Undoing it would take the later changes of these files away too. Undo the later changes first, or pass force: true.`);
      const recording = new RecordingFolder(this.folder);
      await putBack(recording, change);
      const kept = await keepChange(this.folder, { tool: 'undo', summary: `Undone: ${change.summary}`, files: await recording.changed(), undoes: change.id });
      await markUndone(this.folder, change, kept.id);
      // An undo takes back one that undid another: that other stands again.
      if (change.undoes) { const first = await readChange(this.folder, change.undoes); if (first) { const { undoneBy: _by, ...stands } = first; await this.folder.writeText(`${PATHS.changes}/${first.id}.json`, JSON.stringify(stands)); } }
      const definitions = change.files.some((f) => f.path === PATHS.blockDefinitions);
      try {
        if (change.files.some((f) => [PATHS.gear, PATHS.runTags, PATHS.settings].includes(f.path as never))) await this.refresh('context');
        if (definitions) await this.refresh('blocks');
      } finally { await markOutside(this.folder); }
      return { done: kept.summary, change: kept.id };
    }));
  }

  private async refresh(what: Refresh): Promise<void> {
    if (!what || !(await this.runs()).length) return;
    await (what === 'context' ? refreshContext : refreshBlocks)(this.folder);
  }

  /** A folder a newer IsoStride computed is not written by this older one: its files would go back to what they were. */
  private async assertOurs(): Promise<void> {
    const manifest = await readManifest(this.folder);
    if (manifest && manifest.algorithmVersion > ALGORITHM_VERSION) throw new ToolError('This folder was computed by a newer version of IsoStride than this server: update the server (git pull, npm run build:mcp), then try again. Nothing was changed.');
  }

  // What the tools read, each from the file as it is now.

  async runs(): Promise<IndexedRun[]> {
    return (await readJson<RunsIndex>(this.folder, PATHS.runsIndex))?.runs ?? [];
  }

  /** A run by its id; the id of one that is not there is said. */
  async run(id: string): Promise<IndexedRun> {
    const r = (await this.runs()).find((x) => x.id === id);
    if (!r) throw new ToolError(`No run ${id}: search_runs gives the ids.`);
    return r;
  }

  settings(): Promise<SettingsFile> {
    return readSettings(this.folder);
  }

  async metrics(): Promise<MetricInfo[]> {
    return (await readJson<{ metrics: MetricInfo[] }>(this.folder, PATHS.metrics))?.metrics ?? [];
  }

  /** The runs' summaries (loads, zones, best efforts); those of an earlier version computed again first, as the app does. */
  async summaries(): Promise<Record<string, LoadSummary>> {
    const read = () => readJson<{ version?: number; algorithmVersion?: number; runs: Record<string, LoadSummary> }>(this.folder, PATHS.loadSummaries);
    let file = await read();
    if (!summariesCurrent(file) && (await this.runs()).length) {
      await withLock(this.folder, () => refreshContext(this.folder));
      file = await read();
    }
    return file?.runs ?? {};
  }

  /** The load, fitness, fatigue and form of every day up to today. */
  async formDays(settings: SettingsFile): Promise<FormDay[]> {
    const loaded = (await this.runs()).flatMap((r) => (typeof r.load === 'number' ? [{ startTime: r.startTime, load: r.load }] : []));
    return formSeries(loaded, settings.performance, todayDay());
  }

  /** The runner's values a plan is estimated by, as the planner takes them. */
  async anchors(settings: SettingsFile): Promise<Anchors> {
    const today = todayDay();
    const runs = recentRuns(await this.runs(), today);
    return anchorsOf(valuesOn(settings, today), { load: settings.performance.load, sex: settings.performance.sex, runPace: usualPace(runs), runs });
  }

  async options(): Promise<BuilderOptions> {
    return builderOptions(this.folder, await this.runs());
  }

  /** The efforts of the segments kept. */
  async keptInstances(): Promise<BlockInstance[]> {
    return (await readJson<BlockInstancesFile>(this.folder, PATHS.blockInstances))?.instances ?? [];
  }

  /** The efforts of a segment not kept, computed once for the data as it is. */
  async instancesOf(def: BlockDefinition): Promise<BlockInstance[]> {
    const defs = [def];
    return (await cached(this.folder, 'instances', JSON.stringify(defs), () => instancesOf(this.folder, defs))).value[def.id] ?? [];
  }
}

export const dayOfRun = (r: { startTime: string }): string => dayOfTime(r.startTime);
