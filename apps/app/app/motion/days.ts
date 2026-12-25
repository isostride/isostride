/** The analysed videos on the days of the Log's calendar; loaded by it only where there is one. */
import { localDay } from '@isostride/core/log';
import { listAnalyses, type MotionPlace, runsOf, whenRecorded } from '@isostride/core/motion';
import { doubtful } from './words';

/** `score` is null where the results are not reliable, as on the list of the Motion screen. */
export interface DayVideo { id: string; name: string; score: number | null }

/** By the day a video was recorded, else that of the run it is tied to. One with neither has no day: that of its analysis would be a wrong one. */
export async function videosByDay(place: MotionPlace): Promise<Map<string, DayVideo[]>> {
  const all = (await listAnalyses(place)).filter(a => !a.damaged);
  const starts = new Map(all.some(a => !whenRecorded(a) && a.runId) ? (await runsOf(place.folder)).map(r => [r.id, r.startTime]) : []);
  const days = new Map<string, DayVideo[]>();
  const timed = all.flatMap(a => { const at = whenRecorded(a) ?? starts.get(a.runId ?? ''); return at ? [{ a, at }] : []; });
  for (const { a, at } of timed.sort((x, y) => Date.parse(x.at) - Date.parse(y.at))) {
    const day = localDay(at);
    days.set(day, [...(days.get(day) ?? []), { id: a.id, name: a.name, score: doubtful(a) ? null : a.score }]);
  }
  return days;
}
