import type { SavedAnalysesFile, SavedAnalysis } from '@isostride/core/compare';
import { PATHS, readJson, writeJson, type DataFolder } from '@isostride/core/fs';

/** What is saved by name: the comparisons, and the pivots of Statistics (kept alike). */
export type SavedKind = 'analyses' | 'pivots';

export async function readSaved(folder: DataFolder, kind: SavedKind): Promise<SavedAnalysis[]> {
  return (await readJson<SavedAnalysesFile>(folder, PATHS[kind]))?.analyses ?? [];
}

/**
 * Changes the saved comparisons or pivots as the file holds them now, and writes them: a list and the bar
 * above it each kept what they read when they opened, and each wrote its own back
 * whole, so one deleted or renamed in the list came back with the next save (a review found it).
 */
export async function changeSaved(folder: DataFolder, kind: SavedKind, change: (now: SavedAnalysis[]) => SavedAnalysis[]): Promise<SavedAnalysis[]> {
  const next = change(await readSaved(folder, kind));
  await writeJson(folder, PATHS[kind], { analyses: next } satisfies SavedAnalysesFile);
  return next;
}
