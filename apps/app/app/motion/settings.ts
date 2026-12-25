/** The settings of Motion as its screens take them: from the data folder. */
import type { DataFolder } from '@isostride/core/fs';
import { MOTION_DEFAULTS, type MotionSettings, parseMotionSettings, readMotionSettings, writeMotionSettings } from '@isostride/core/motion';
import { readPref, writePref } from './prefs';

/** Where this browser kept the choices of the last analysis before they were settings: taken over once. */
const BEFORE = 'motion.options';

export async function keptSettings(folder: DataFolder): Promise<MotionSettings> {
  const kept = await readMotionSettings(folder).catch(() => null);
  if (kept) return kept;
  const before = readPref(BEFORE);
  if (!before) return MOTION_DEFAULTS;
  try {
    const taken = parseMotionSettings(JSON.parse(before));
    void keepSettings(folder, taken).catch(() => undefined);
    return taken;
  } catch { return MOTION_DEFAULTS; }
}

let last: Promise<unknown> = Promise.resolve();
/** One after the other, so that the file ends with what was set last. */
export function keepSettings(folder: DataFolder, settings: MotionSettings): Promise<void> {
  const written = last.then(() => writeMotionSettings(folder, settings)).then(() => writePref(BEFORE, null));
  last = written.catch(() => undefined);
  return written;
}
