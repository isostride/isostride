import { FolderBusy, withFolderLock, type DataFolder } from '@isostride/core/fs';

/** How long a change waits for the app to end what it writes (an import, a recompute), ms. */
const WAIT = 60_000;
/** The folders this server holds now: a change that computes what it needs on the way holds it already. */
const held = new WeakSet<DataFolder>();

/** Runs a change of the folder while the app, open on the same folder, writes nothing it computes (core/fs/shared). */
export async function withLock<T>(folder: DataFolder, work: () => Promise<T>): Promise<T> {
  if (held.has(folder)) return work();
  try {
    return await withFolderLock(folder, 'server', async () => {
      held.add(folder);
      try { return await work(); } finally { held.delete(folder); }
    }, WAIT);
  } catch (e) {
    if (e instanceof FolderBusy) throw new FolderBusy('The IsoStride app is importing or computing this folder\'s runs now. Nothing was changed: try again in a moment.');
    throw e;
  }
}
