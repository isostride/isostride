import { createHash } from 'node:crypto';
import { PATHS, type DataFolder, type FolderEntry } from '@isostride/core/fs';

/**
 * What the server changed, kept so that it can be undone (the runner chose changes made at once, with a way back): each
 * change with the files the runner entered (.isostride/user) as they were before it. What is computed from them is not
 * kept: it is computed again.
 */
export interface ChangedFile {
  path: string;
  /** the file before the change; null: there was none */
  before: string | null;
  /** the fingerprint of the file the change left; null: it removed the file */
  after: string | null;
}

export interface Change {
  id: string;
  /** ISO time */
  at: string;
  tool: string;
  summary: string;
  files: ChangedFile[];
  /** the change that undid it */
  undoneBy?: string;
  /** the change this one undid */
  undoes?: string;
}

/** How many changes are kept; the oldest are let go first. */
export const CHANGES_KEPT = 100;

const hash = (text: string | null) => (text === null ? null : createHash('sha256').update(text).digest('hex').slice(0, 16));
const fileOf = (id: string) => `${PATHS.changes}/${id}.json`;

/** Whether a file is one the runner entered; the marks of new runs are the app's own note, not an entry. */
const entered = (p: string) => p.startsWith(`${PATHS.user}/`) && p !== PATHS.newRuns;

/** The folder of one change: what it writes goes through, the files the runner entered noted as they were first. */
export class RecordingFolder implements DataFolder {
  private readonly before = new Map<string, string | null>();
  constructor(private readonly folder: DataFolder) {}

  get name(): string { return this.folder.name; }
  list(p: string): Promise<FolderEntry[]> { return this.folder.list(p); }
  readBytes(p: string): Promise<Uint8Array> { return this.folder.readBytes(p); }
  readText(p: string): Promise<string | null> { return this.folder.readText(p); }
  writeBytes(p: string, bytes: Uint8Array): Promise<void> { return this.folder.writeBytes(p, bytes); }

  private async note(p: string): Promise<void> {
    if (entered(p) && !this.before.has(p)) this.before.set(p, await this.folder.readText(p));
  }

  async writeText(p: string, text: string): Promise<void> {
    await this.note(p);
    await this.folder.writeText(p, text);
  }

  async remove(p: string): Promise<void> {
    await this.note(p);
    await this.folder.remove(p);
  }

  /** The files changed, a file left as it was not among them. */
  async changed(): Promise<ChangedFile[]> {
    const out: ChangedFile[] = [];
    for (const [path, before] of this.before) {
      const now = await this.folder.readText(path);
      if (now !== before) out.push({ path, before, after: hash(now) });
    }
    return out;
  }

  /** Puts the files back as they were: the change failed half-way. */
  async rollBack(): Promise<void> {
    for (const f of await this.changed()) await restore(this.folder, f);
  }
}

const restore = (folder: DataFolder, f: ChangedFile) => (f.before === null ? folder.remove(f.path) : folder.writeText(f.path, f.before));

/** An id that sorts by time. */
let last = 0;
function newChangeId(): string {
  last = Math.max(Date.now(), last + 1);
  return `c-${last.toString(36)}`;
}

export async function keepChange(folder: DataFolder, change: Omit<Change, 'id' | 'at'>): Promise<Change> {
  const id = newChangeId();
  const kept: Change = { id, at: new Date().toISOString(), ...change };
  await folder.writeText(fileOf(id), JSON.stringify(kept));
  const all = await changeIds(folder);
  for (const old of all.slice(0, Math.max(0, all.length - CHANGES_KEPT))) await folder.remove(fileOf(old));
  return kept;
}

async function changeIds(folder: DataFolder): Promise<string[]> {
  return (await folder.list(PATHS.changes)).flatMap((e) => (/^c-[a-z0-9]+\.json$/.test(e.name) ? [e.name.slice(0, -5)] : [])).sort();
}

export async function readChange(folder: DataFolder, id: string): Promise<Change | null> {
  if (!/^c-[a-z0-9]+$/.test(id)) return null;
  const text = await folder.readText(fileOf(id));
  return text === null ? null : (JSON.parse(text) as Change);
}

/** The changes kept, the latest first. */
export async function readChanges(folder: DataFolder, limit = CHANGES_KEPT): Promise<Change[]> {
  const ids = (await changeIds(folder)).reverse().slice(0, limit);
  return (await Promise.all(ids.map((id) => readChange(folder, id)))).filter((c): c is Change => c !== null);
}

/** The latest change that still stands and undid nothing itself: what an undo without an id takes back. */
export async function latestToUndo(folder: DataFolder): Promise<Change | null> {
  return (await readChanges(folder)).find((c) => !c.undoneBy && !c.undoes) ?? null;
}

/** The files of a change that were changed again since, by the app, by the runner or by a later change. */
export async function changedSince(folder: DataFolder, change: Change): Promise<string[]> {
  const out: string[] = [];
  for (const f of change.files) if (hash(await folder.readText(f.path)) !== f.after) out.push(f.path);
  return out;
}

/** Puts a change's files back as they were before it. */
export async function putBack(folder: DataFolder, change: Change): Promise<void> {
  for (const f of change.files) await restore(folder, f);
}

export async function markUndone(folder: DataFolder, change: Change, by: string): Promise<void> {
  await folder.writeText(fileOf(change.id), JSON.stringify({ ...change, undoneBy: by }));
}
