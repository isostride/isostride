import { PATHS, readJson, writeJson, type DataFolder } from './folder';

/**
 * One folder open in two programs at once, the app in the browser and the MCP server (ADR "Logic shared by the app and
 * the MCP server"): one writes what is computed at a time, by a lock in the folder, and the app learns by a marker that
 * the server changed something.
 */
export type Holder = 'app' | 'server';
interface LockFile { by: Holder; id: string; until: number }

/** How long a lock holds with no word from its holder, ms: a tab closed or a server stopped in the middle of a job gives way after it. */
export const LOCK_FOR = 30_000;
const RENEW_EVERY = 10_000;
const LOOK_EVERY = 300;
/** Between writing the lock and reading whose it is: two that saw the folder free at once, the later writer has it. */
const SETTLE = 40;

/** The folder stayed locked by the other program as long as one would wait. */
export class FolderBusy extends Error {}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
// A lock being written may read half of it, or none: no lock yet, the next look tells.
const readLock = async (folder: DataFolder): Promise<LockFile | null> => readJson<LockFile>(folder, PATHS.lock).catch(() => null);

/** Whether some program is writing what is computed now. */
export const isLocked = async (folder: DataFolder): Promise<boolean> => ((await readLock(folder))?.until ?? 0) > Date.now();

/** Runs a job that writes what is computed while no other program does. `waitMs`: how long to wait for the other; as long as it takes when left out. */
export async function withFolderLock<T>(folder: DataFolder, by: Holder, work: () => Promise<T>, waitMs = Infinity): Promise<T> {
  const id = `${by}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const hold = () => writeJson(folder, PATHS.lock, { by, id, until: Date.now() + LOCK_FOR } satisfies LockFile);
  const since = Date.now();
  for (;;) {
    const held = await readLock(folder);
    // The app's own jobs take turns before they come here (lib/client/worker): a lock of the app's is one a page closed or
    // loaded again in the middle of a job left behind, and the runner would wait it out for nothing.
    if (!held || held.until < Date.now() || (by === 'app' && held.by === 'app')) {
      await hold();
      await sleep(SETTLE);
      if ((await readLock(folder))?.id === id) break;
    }
    if (Date.now() - since > waitMs) throw new FolderBusy(held?.by ?? '');
    await sleep(LOOK_EVERY);
  }
  const renewing = setInterval(() => { hold().catch(() => undefined); }, RENEW_EVERY);
  try {
    return await work();
  } finally {
    clearInterval(renewing);
    // Only its own: one that ran out was taken by the other.
    if ((await readLock(folder))?.id === id) await folder.remove(PATHS.lock).catch(() => undefined);
  }
}

/** Says that the folder was changed by a program other than the app. */
export async function markOutside(folder: DataFolder): Promise<void> {
  await writeJson(folder, PATHS.outside, { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` });
}
/** The last change from outside the app; null: none yet. */
export async function readOutside(folder: DataFolder): Promise<string | null> {
  return (await readJson<{ id?: string }>(folder, PATHS.outside).catch(() => null))?.id ?? null;
}

const turns = new Map<string, Promise<unknown>>();
/**
 * Runs a change of one file the runner entered, read and then written, while no other change of it does: of this page, and
 * where the browser has locks also of the app's other tabs. Two at once would each write back what the other had not told yet.
 */
export function alone<T>(path: string, work: () => Promise<T>): Promise<T> {
  // i18n-ignore
  if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request(`isostride:${path}`, work) as Promise<T>;
  const turn = (turns.get(path) ?? Promise.resolve()).then(work);
  turns.set(path, turn.catch(() => undefined));
  return turn;
}
