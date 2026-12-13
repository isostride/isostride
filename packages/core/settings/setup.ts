import { PATHS, readJson, writeJson, type DataFolder } from '@isostride/core/fs';

/**
 * The setup wizard (the runner asked for a wizard reachable from Settings that also
 * runs at the start: the settings, the choice of model, the folder's import and the like): whether it was gone through or skipped in a folder, kept in the folder, so that it
 * opens by itself once in each folder (it runs at the first start), on a
 * folder set up before too, filled with what is saved there.
 */
export interface SetupFile {
  state: 'done' | 'skipped';
  /** ISO time */
  at: string;
}

export async function readSetup(folder: DataFolder): Promise<SetupFile | null> {
  const f = await readJson<SetupFile>(folder, PATHS.setup);
  return f && (f.state === 'done' || f.state === 'skipped') ? f : null;
}

export async function writeSetup(folder: DataFolder, state: SetupFile['state'], at = new Date()): Promise<void> {
  await writeJson(folder, PATHS.setup, { state, at: at.toISOString() } satisfies SetupFile);
}

/** The wizard opens by itself on a folder where it was neither gone through nor skipped. */
export function setupWanted(setup: SetupFile | null): boolean {
  return !setup;
}
