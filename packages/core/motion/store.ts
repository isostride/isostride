/**
 * The analyses of videos, kept in the runner's folder under .isostride/motion/<id>/ (requirement "Analyses kept in the
 * folder"): summary.json (what the list shows), analysis.json (the report and the skeleton of each frame), thumbnail.webp,
 * and as files the video and the pictures made from it. Beside user/ and derived/: Recompute everything does not touch it.
 */
import { MOTION_CHANGED, PATHS, readJson, writeJson, type DataFolder } from '@isostride/core/fs';
import type { Report } from './analyse';
import { evaluate, hiddenBySlowMotion, scoreOf } from './evaluator';
import { emptyRun, type PoseFrame } from './gait';
import type { AnalysisOptions, AnalysisResult } from './protocol';
import type { ScoreOwn } from './score';

/** The folder open in the app: its texts through the DataFolder, the videos straight through its handle, never read whole. */
export interface MotionPlace { folder: DataFolder; handle: FileSystemDirectoryHandle }

/** What the list shows, small enough to read all of. */
export interface Summary {
  id: string;
  name: string;
  createdAt: number;
  /** When it was recorded, by the file or by the runner; null when neither says. */
  recordedAt: string | null;
  /** The day of it (yyyy-mm-dd), given by the runner without a time; never beside `recordedAt`. */
  recordedDay?: string;
  /** The run of the folder it belongs to: chosen by the runner, or null for none; not there while nothing was chosen by hand. */
  runId?: string | null;
  seconds: number;            // analysed
  /** Where in the video the analysed part starts, seconds, and when it was measured; not there in one made before they were kept. */
  from?: number;
  measuredAt?: number;
  /** Null when nothing that counts in the score could be measured. */
  score: number | null;
  grade: string;
  cadence: number | null;
  contactMs: number | null;
  bounceCm: number | null;
  leanDegrees: number | null;
  aheadCm: number | null;
  /** Slow motion hides the cadence or the time of contact, so that the score is of the rest. */
  slowMotion: boolean;
  view: Report['run']['camera_view'];
  heightCm: number | null;
  hasVideo: boolean;
  /** The name of the video in the analysis's folder. */
  video: string | null;
  bytes: number;
  /** Only in the file: the analysis is written anew just now, or that was cut off (writeResults), so that what was measured is told by it. */
  unsettled?: true;
  /** Not in the file: said of an analysis nothing of which can be read any more, so that it can still be deleted. */
  damaged?: true;
}

export interface Analysis {
  id: string;
  fileName: string;
  options: AnalysisOptions;
  report: Report;
  poses: PoseFrame[];
  video: AnalysisResult['video'];
}

export type FileKind = 'video' | 'strobe' | 'depth' | 'thumbnail';
const NAMES: Record<Exclude<FileKind, 'video'>, string> = { strobe: 'strobe.png', depth: 'depth.mp4', thumbnail: 'thumbnail.webp' };
const dirOf = (id: string) => `${PATHS.motion}/${id}`;

// ── Files, as streams ──────────────────────────────────────────────────────────

const missing = (e: unknown) => e instanceof DOMException && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError');

async function directory(place: MotionPlace, id: string): Promise<FileSystemDirectoryHandle> {
  let at = place.handle;
  for (const part of dirOf(id).split('/')) at = await at.getDirectoryHandle(part);
  return at;
}

/** Its analysis may have been deleted meanwhile, and its folder is not made again. */
async function writeBlob(place: MotionPlace, id: string, name: string, blob: Blob): Promise<void> {
  const at = await directory(place, id);
  const there = await at.getFileHandle(name).then(() => true, () => false);
  const writable = await (await at.getFileHandle(name, { create: true })).createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (e) {
    // No room, or the disk went away: nothing half written is left, and what was there before stays, since only closing replaces it
    await writable.abort().catch(() => undefined);
    if (!there) await at.removeEntry(name).catch(() => undefined);
    throw e;
  }
}

/**
 * One writer of an analysis at a time, in all tabs: its summary is read, changed and written back, and of two changes at
 * once the first would be lost.
 */
const inTurn = <T>(id: string, work: () => Promise<T>): Promise<T> => navigator.locks.request(`isostride-motion-${id}`, work) as Promise<T>;

/** A file of an analysis, read from the disk only as it is played; undefined when it is not there. */
export async function getFile(place: MotionPlace, id: string, kind: FileKind): Promise<File | undefined> {
  const name = kind === 'video' ? (await findSummary(place, id))?.video : NAMES[kind];
  if (!name) return undefined;
  try {
    return await (await (await directory(place, id)).getFileHandle(name)).getFile();
  } catch (e) {
    if (missing(e)) return undefined;
    throw e;
  }
}

// ── What changed, told to the screens and the other tabs ───────────────────────

const listeners = new Set<() => void>();
export const onChange = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const channel = typeof BroadcastChannel === 'undefined' || typeof window === 'undefined' ? null : new BroadcastChannel('isostride-motion');
channel?.addEventListener('message', () => told());
function told() {
  listeners.forEach(l => l());
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(MOTION_CHANGED));
}
function changed() {
  told();
  channel?.postMessage('changed');
}

// ── The analyses ───────────────────────────────────────────────────────────────

export const getSummary = (place: MotionPlace, id: string) => readJson<Summary>(place.folder, `${dirOf(id)}/summary.json`);
export const getAnalysis = (place: MotionPlace, id: string) => readJson<Analysis>(place.folder, `${dirOf(id)}/analysis.json`);

/** How many there are, without reading them. */
export const countAnalyses = async (folder: DataFolder) => (await folder.list(PATHS.motion)).filter(e => e.kind === 'directory').length;

/** Nothing found may also be a folder that went away (a disk taken out): the DataFolder tells the two not apart. Throws then. */
async function seen(place: MotionPlace): Promise<void> {
  for await (const _ of place.handle.entries()) return;
}

/**
 * The summary, as the list and the page show it; null: no such analysis. One cut off while it was written is made again
 * from the analysis itself, and where that cannot be read either it is there as damaged, to be deleted.
 */
export async function findSummary(place: MotionPlace, id: string): Promise<Summary | null> {
  const read = async <T>(file: Promise<T | null>) => {
    // Damaged is as good as missing; a disk that cannot be read is neither
    try { return await file; } catch (e) { if (e instanceof SyntaxError) return null; throw e; }
  };
  const file = await read(getSummary(place, id));
  if (file) {
    // Nothing had 50 points in an analysis made before (scoreOf): which of the two it is only the analysis tells
    const { unsettled, ...kept } = file, told = unsettled || file.score === 50 ? await read(getAnalysis(place, id)) : null;
    return { ...kept, ...(told?.report && figures(told.report, told.options)) };
  }
  const files = (await place.folder.list(PATHS.motion)).some(e => e.kind === 'directory' && e.name === id) ? await place.folder.list(dirOf(id)) : null;
  if (!files) { await seen(place); return null; }
  const analysis = await read(getAnalysis(place, id));
  const video = files.find(f => /^video\.\w+$/.test(f.name))?.name ?? null;
  const made = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)/.exec(id), createdAt = made ? Date.UTC(+made[1], +made[2] - 1, +made[3], +made[4], +made[5], +made[6]) : 0;
  const at = await directory(place, id), sizes = await Promise.all(files.filter(f => f.name === video || f.name === NAMES.strobe || f.name === NAMES.depth)
    .map(async f => (await (await at.getFileHandle(f.name)).getFile()).size));
  const base = { id, name: analysis ? withoutExtension(analysis.fileName) : id, createdAt, recordedAt: null, hasVideo: !!video, video, bytes: sizes.reduce((a, b) => a + b, 0) };
  return analysis?.report ? { ...base, ...figures(analysis.report, analysis.options) } : {
    ...base, damaged: true, seconds: 0, score: 0, grade: '', cadence: null, contactMs: null, bounceCm: null, leanDegrees: null, aheadCm: null, slowMotion: false, view: 'side', heightCm: null,
  };
}

const withoutExtension = (name: string) => name.replace(/\.[^.]+$/, '');
const figures = ({ run, evaluation }: Report, options: AnalysisOptions) => ({
  from: options.from, seconds: run.analysis_duration_s, score: scoreOf(evaluation), grade: evaluation.grade,
  cadence: run.cadence_spm, contactMs: run.avg_ground_contact_ms, bounceCm: run.vertical_oscillation_cm,
  leanDegrees: run.avg_trunk_lean, aheadCm: run.avg_overstride_cm, slowMotion: hiddenBySlowMotion(run),
  view: run.camera_view, heightCm: options.heightCm,
});

/** The day it is listed by, ms: that of the recording, else that of the analysis. */
const listedAt = (s: Summary) => { const when = whenRecorded(s); return when ? Date.parse(when) : s.createdAt; };

/** The analyses of the folder, the one recorded last first. One that cannot be read now leaves the others shown. */
export async function listAnalyses(place: MotionPlace): Promise<Summary[]> {
  const dirs = (await place.folder.list(PATHS.motion)).filter(e => e.kind === 'directory');
  if (!dirs.length) await seen(place);
  const found = await Promise.all(dirs.map(d => findSummary(place, d.name).catch(() => null)));
  return found.filter(s => s !== null).sort((a, b) => listedAt(b) - listedAt(a) || b.createdAt - a.createdAt);
}

/**
 * The results in both files. A disk that gets full, or a tab closed, between the two would leave the list with other results
 * than the page: the summary there before says first that the analysis tells them.
 */
async function writeResults(place: MotionPlace, before: Summary | null, analysis: Analysis, summary: Summary): Promise<void> {
  const file = `${dirOf(summary.id)}/summary.json`;
  if (before && !before.damaged) await writeJson(place.folder, file, { ...before, measuredAt: Date.now(), unsettled: true } satisfies Summary);
  await writeJson(place.folder, `${dirOf(summary.id)}/analysis.json`, analysis);
  await writeJson(place.folder, file, summary);
}

/** Deleted while it was measured anew. */
export class Gone extends Error {}

export interface Saved { id: string; videoKept: boolean }

/** Read in a list of folders: the day and time it was made, and a few letters for two in one second. */
const newId = (now = new Date()) =>
  `${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;

const extension = (name: string) => /\.(\w{2,4})$/.exec(name)?.[1].toLowerCase() ?? 'mp4';

/**
 * A new analysis, or with an id the same one measured anew; a depth map it has stays, since it does not depend on the
 * runner. The results are written before the video: where there is no room for the video, or the tab is closed
 * meanwhile, the analysis is kept without it, and the page asks for the file when it is opened.
 */
export async function saveAnalysis(
  place: MotionPlace, file: { name: string; blob: Blob; recordedAt: string | null } | null, options: AnalysisOptions, result: AnalysisResult, again?: string,
  /** The results are there, and only the video is still copied. */
  onKept?: (id: string) => void,
): Promise<Saved> {
  const [before, known] = again ? await Promise.all([findSummary(place, again), getAnalysis(place, again).catch(() => null)]) : [null, null];
  if (again && !before) throw new Gone('This analysis was deleted'); // i18n-ignore: never shown
  const id = again ?? newId();
  const { report, poses, video, thumbnail, strobe, depth } = result;
  const fileName = known?.fileName ?? file?.name ?? '';
  const oldDepth = again && options.depth && !depth ? await getFile(place, id, 'depth') : undefined;
  const oldVideo = again ? await getFile(place, id, 'video') : undefined;
  const pictures = [['thumbnail', thumbnail, false], ['strobe', strobe, false], ['depth', depth, !!oldDepth]] as const;
  try {
    // The pictures first: where one does not fit, an analysis measured anew stays as it was. Of a new one they come last,
    // or a list read meanwhile would show it as damaged.
    const draw = async () => { for (const [kind, blob] of pictures) if (blob) await writeBlob(place, id, NAMES[kind], blob); };
    if (again) await draw();
    await inTurn(id, async () => {
      // Read again: it may have been renamed, tied to a run or deleted since
      const now = again ? await findSummary(place, id) : null;
      if (again && !now) throw new Gone('This analysis was deleted'); // i18n-ignore: never shown
      await writeResults(place, now, { id, fileName, options, report, poses, video }, {
        id, name: now?.name ?? withoutExtension(fileName),
        createdAt: now?.createdAt ?? Date.now(), measuredAt: Date.now(),
        recordedAt: now?.recordedAt ?? file?.recordedAt ?? null,
        ...(now?.recordedDay && { recordedDay: now.recordedDay }),
        ...(now?.runId !== undefined && { runId: now.runId }),
        ...figures(report, options),
        hasVideo: !!oldVideo, video: now?.video ?? null,
        bytes: (oldVideo?.size ?? 0) + (strobe?.size ?? 0) + (depth?.size ?? oldDepth?.size ?? 0),
      });
      if (again) for (const [kind, blob, keep] of pictures) if (!blob && !keep) await place.folder.remove(`${dirOf(id)}/${NAMES[kind]}`);
    });
    if (!again) await draw();
  } catch (e) {
    // A new one that could not be written whole would never be shown
    if (!again) await place.folder.remove(dirOf(id)).catch(() => undefined);
    else if (missing(e) && !await findSummary(place, id)) throw new Gone('This analysis was deleted'); // i18n-ignore: never shown
    throw e;
  }
  let videoKept = true;
  if (file) {
    onKept?.(id);
    changed();   // it can be opened while its video, which may be long, is written
    // Without it the results stand: a failure here is no reason to write them once more
    videoKept = await putVideo(place, id, file.name, file.blob).then(() => true, () => false);
  }
  changed();
  return { id, videoKept };
}

async function change(place: MotionPlace, id: string, by: (s: Summary) => Partial<Summary>): Promise<void> {
  await inTurn(id, async () => {
    const summary = await findSummary(place, id);
    if (summary && !summary.damaged) await writeJson(place.folder, `${dirOf(id)}/summary.json`, { ...summary, ...by(summary) });
  });
  changed();
}

/**
 * Gives the analyses already made the score of the ranges and weights set now, from what was measured then; the measurements
 * stay. One that cannot be read is passed over. How many were scored by other ones.
 */
export async function scoreAgain(place: MotionPlace, own: ScoreOwn, done?: (share: number) => void): Promise<number> {
  const all = (await listAnalyses(place)).filter(s => !s.damaged);
  let scored = 0;
  try {
    for (const [i, { id }] of all.entries()) {
      await inTurn(id, async () => {
        // Read here: either may have been measured anew or deleted since
        const [summary, analysis] = await Promise.all([findSummary(place, id), getAnalysis(place, id).catch((e: unknown) => { if (e instanceof SyntaxError) return null; throw e; })]);
        if (!summary || !analysis) return;
        const { report } = analysis, evaluation = evaluate({ ...emptyRun(), ...report.run }, report.charts.rows.map(r => ({ trunk_lean_angle: r.trk })), own);
        // By the same values too, one made by an older version may have other words, or points for nothing
        if (JSON.stringify([analysis.options.score ?? {}, report.evaluation]) === JSON.stringify([own, evaluation])) return;
        const options = { ...analysis.options, score: own };
        await writeResults(place, summary, { ...analysis, options, report: { ...report, evaluation } }, { ...summary, measuredAt: Date.now(), score: evaluation.overall_score, grade: evaluation.grade });
        scored++;
      });
      done?.((i + 1) / all.length);
    }
  } finally {
    if (scored) changed();
  }
  return scored;
}

export const renameAnalysis = (place: MotionPlace, id: string, name: string) => change(place, id, () => ({ name }));

/** The run it belongs to, by the runner's choice; null: none; undefined: the one found by the time again. */
export const tieToRun = (place: MotionPlace, id: string, runId: string | null | undefined) => change(place, id, () => ({ runId }));

/** When it was recorded, by the runner: a time (ISO), a day alone (yyyy-mm-dd), or null for not known. */
export const setRecorded = (place: MotionPlace, id: string, when: string | null) => {
  const dayAlone = when?.length === 10;
  return change(place, id, () => ({ recordedAt: dayAlone ? null : when, recordedDay: dayAlone ? when : undefined }));
};

/** When it was recorded: the time, or the noon of a day given alone, on this computer's clock; null when not known. */
export const whenRecorded = (s: Summary): string | null => s.recordedAt ?? (s.recordedDay ? new Date(`${s.recordedDay}T12:00:00`).toISOString() : null);

/** Puts back a video that did not fit. */
export const attachVideo = (place: MotionPlace, id: string, file: File): Promise<void> => putVideo(place, id, file.name, file);

/** Its video, in the folder and in the summary, or in neither: one the summary does not know takes room and is never shown. */
async function putVideo(place: MotionPlace, id: string, of: string, blob: Blob): Promise<void> {
  const name = `video.${extension(of)}`, had = (await findSummary(place, id))?.hasVideo;
  await writeBlob(place, id, name, blob);
  try {
    await change(place, id, s => ({ hasVideo: true, video: name, bytes: s.bytes + (s.hasVideo ? 0 : blob.size) }));
  } catch (e) {
    if (!had) await place.folder.remove(`${dirOf(id)}/${name}`).catch(() => undefined);
    throw e;
  }
}

export async function deleteAnalysis(place: MotionPlace, id: string): Promise<void> {
  await inTurn(id, () => place.folder.remove(dirOf(id)));
  changed();
}
