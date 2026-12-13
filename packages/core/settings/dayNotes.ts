import { PATHS, readJson, writeJson, type DataFolder } from '@isostride/core/fs';

/**
 * The runner's notes of days (a day says more than its numbers: ill, travelling, a bad night): one text a
 * day, kept in user/day-notes.json. A note is of its day alone: unlike a measurement it does not hold until
 * the next one, and no run is computed by it, so saving one recomputes nothing.
 */

/** The notes by their day, YYYY-MM-DD. */
export type DayNotes = Record<string, string>;

/** The longest note kept, characters. */
export const DAY_NOTE_MAX = 1000;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** A note as it is kept: without the space around it, no longer than the longest. */
export const trimNote = (text: string): string => text.trim().slice(0, DAY_NOTE_MAX).trimEnd();

/** The notes of a file that read: a day and a text that is not empty, in the order of the days. */
export function parseDayNotes(v: unknown): DayNotes {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v)
    .flatMap(([day, text]): [string, string][] => (DAY_RE.test(day) && typeof text === 'string' && trimNote(text) ? [[day, trimNote(text)]] : []))
    .sort(([a], [b]) => a.localeCompare(b)));
}

export async function readDayNotes(folder: DataFolder): Promise<DayNotes> {
  return parseDayNotes((await readJson<{ notes?: unknown }>(folder, PATHS.dayNotes))?.notes);
}

/** Writes a day's note over the one it had (an empty one removes it), the other days' as the file holds them; gives back them all. */
export async function writeDayNote(folder: DataFolder, day: string, text: string): Promise<DayNotes> {
  const notes = parseDayNotes({ ...(await readDayNotes(folder)), [day]: text });
  await writeJson(folder, PATHS.dayNotes, { notes });
  return notes;
}
