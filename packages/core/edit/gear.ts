import { PATHS, alone, type DataFolder } from '@isostride/core/fs';
import { readGear, writeGear, type Gear } from '@isostride/core/gear';
import { renameInRules } from './definitions';

/** The gear changed as the file holds it now; a pair of shoes or a sensor renamed, the segments' rules naming it follow. */
export const changeGear = (folder: DataFolder, change: (all: Gear[]) => Gear[]): Promise<Gear[]> => alone(PATHS.gear, async () => {
  const before = await readGear(folder);
  const next = change(before);
  for (const g of next) {
    const was = before.find((x) => x.id === g.id);
    // A foot pod is no dimension a rule names: only shoes and heart rate sensors are renamed in the rules.
    if (was && was.name !== g.name && g.type !== 'footPod') await renameInRules(folder, g.type === 'shoes' ? 'shoes' : 'heartRateSources', was.name, g.name);
  }
  await writeGear(folder, next);
  return next;
});
