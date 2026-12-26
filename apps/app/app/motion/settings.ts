/** The settings of Motion as its screens take them: from the data folder. */
import type { DataFolder } from '@isostride/core/fs';
import { changeMotionSettings, MOTION_DEFAULTS, type MotionSettings, parseMotionSettings, readMotionSettings, rebaseSettings, type ScoreOwn } from '@isostride/core/motion';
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
    void keepSettings(folder, { at: MOTION_DEFAULTS }, taken).catch(() => undefined);
    return taken;
  } catch { return MOTION_DEFAULTS; }
}

let last: Promise<unknown> = Promise.resolve();
/**
 * One after the other, so that the file ends with what was set last.
 * @param known the settings as the screen last read or wrote them: only what differs from them is written. Moved on once
 *   it is, so that what the folder did not take is written with the next change.
 */
export function keepSettings(folder: DataFolder, known: { at: MotionSettings }, next: MotionSettings): Promise<void> {
  const written = last.then(async () => {
    await changeMotionSettings(folder, known.at, next);
    known.at = next;
    writePref(BEFORE, null);
  });
  last = written.catch(() => undefined);
  return written;
}

/** The score as the folder holds it now, once what was changed here is written: another tab may have set another since this one was opened. */
export async function scoreNow(folder: DataFolder): Promise<ScoreOwn> {
  await last;
  return (await readMotionSettings(folder) ?? MOTION_DEFAULTS).score;
}

/**
 * What was filled in for the next video, and over which settings. It outlives the screen, as the chosen video does
 * (DropZone): a change from outside the app draws the screen anew, and the video would be measured with another's height.
 */
let filled: { folder: DataFolder; from: MotionSettings; to: MotionSettings } | null = null;
export const keepFilled = (next: typeof filled) => { filled = next; };
/** The settings with what was filled in on top of them. */
export const withFilled = (folder: DataFolder, settings: MotionSettings) => filled?.folder === folder ? rebaseSettings(settings, filled.from, filled.to) : settings;
