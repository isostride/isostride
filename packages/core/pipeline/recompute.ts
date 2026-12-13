import { PATHS, emptyManifest, writeManifest, type DataFolder } from '@isostride/core/fs';
import type { ImportOptions, ImportReport } from '@isostride/core/ingest';
import { importFolder } from './importFolder';

/**
 * "Recompute everything": deletes derived/, forgets which files were imported,
 * and rebuilds steps 1–5 from the FIT files. user/ and the FIT files are not touched.
 */
export async function recomputeEverything(folder: DataFolder, opts: ImportOptions = {}): Promise<ImportReport> {
  await folder.remove(PATHS.derived);
  await folder.remove(PATHS.legacyManifest);
  await writeManifest(folder, emptyManifest());
  return importFolder(folder, opts);
}
