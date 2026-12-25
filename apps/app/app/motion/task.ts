/** The analysis or the video that is being made. It goes on while other pages are looked at. */
import { useSyncExternalStore } from 'react';
import { type AnalysisOptions, recordedAt, Gone, type MotionPlace, saveAnalysis, type Saved, type ChartsData, type Phase, PHASES, type PoseFrame, type Progress } from '@isostride/core/motion';
import { analyseVideo, cancel, PipelineError, renderOverlay } from './client';
import { t } from '@isostride/core/i18n';
import { notify } from '@/components';
import { openHandle } from '@/lib/client';
import { writePref } from './prefs';

export interface Task {
  /** Of an analysis that is measured anew. */
  id?: string;
  name: string;
  place: MotionPlace;
  video: Blob;
  options: AnalysisOptions;
  progress: Progress | null;
  /** The furthest step begun; loading a network for a later step does not go back. */
  reached: Phase;
  state: 'running' | 'failed';
  /** Being written into the folder, where nothing can stop it; the id once the results are there and only the video is copied. */
  saving?: { id: string | null };
  error?: { code: PipelineError['code']; message: string };
}

/** `elsewhere`: in a folder that is no longer the open one. */
export type Kept = Saved & { elsewhere: boolean };

/** The video with the skeleton of one analysis. */
export interface Rendering { id: string; share: number; problem?: string }

let task: Task | null = null, rendering: Rendering | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const changed = () => listeners.forEach(l => l());
function set(next: Task | null) { task = next; changed(); }
function setRendering(next: Rendering | null) { rendering = next; changed(); }
export const taskFailed = () => task?.state === 'failed';
export const useTask = () => useSyncExternalStore(subscribe, () => task);
export const useRendering = () => useSyncExternalStore(subscribe, () => rendering);
/** The worker does one thing at a time. */
const busy = () => task?.state === 'running' || (rendering !== null && !rendering.problem);
export const useBusy = () => useSyncExternalStore(subscribe, busy);
if (typeof window !== 'undefined') addEventListener('beforeunload', e => { if (busy() || unsaved) e.preventDefault(); });
/** A failure seen is put away; results still to be saved are not, only `discardTask` gives them up. */
export const clearTask = () => { if (task?.state === 'failed' && !unsaved) set(null); };
export const discardTask = () => { if (task?.state === 'failed') { unsaved = null; set(null); } };
/** The writing of results that the folder did not take: minutes of work, kept until the writing is tried again or given up. */
let unsaved: (() => Promise<Kept | null>) | null = null;
export const saveAgain = () => unsaved?.() ?? Promise.resolve(null);
export const stopTask = () => cancel();

const failureOf = (error: unknown) => error instanceof PipelineError ? error
  // i18n-ignore: a code, and the word the reason is told by (words.ts)
  : new PipelineError('other', error instanceof Error ? `${error.name === 'QuotaExceededError' ? 'Quota: ' : ''}${error.message}` : String(error));

/** Null when stopped or failed. */
export async function runRendering(id: string, video: Blob, charts: ChartsData, label: string[]): Promise<Blob | null> {
  if (busy()) return null;
  setRendering({ id, share: 0 });
  try {
    const made = await renderOverlay(video, charts, label, p => setRendering({ id, share: p.total ? p.done / p.total : 0 }));
    setRendering(null);
    return made;
  } catch (error) {
    const failure = failureOf(error);
    setRendering(failure.code === 'cancelled' ? null : { id, share: 0, problem: failure.message });
    return null;
  }
}

export const FRAME_MS = 'motion.frame-ms';

/**
 * With an id and its poses an analysis is measured anew; otherwise a new one is made.
 * A depth map it already has is not made again. Null when stopped or failed.
 */
export async function runTask(
  place: MotionPlace, name: string, blob: Blob, options: AnalysisOptions, again?: { id: string; poses: PoseFrame[]; hasDepth: boolean },
): Promise<Kept | null> {
  if (busy() || unsaved) return null;
  set({ id: again?.id, name, place, video: blob, options, progress: null, reached: 'models', state: 'running' });
  try {
    const result = await analyseVideo(blob, again?.hasDepth ? { ...options, depth: false } : options, progress => {
      if (!task) return;
      const reached = PHASES.indexOf(progress.phase) > PHASES.indexOf(task.reached) ? progress.phase : task.reached;
      if (progress.phase === 'pose' && progress.perFrameMs) writePref(FRAME_MS, String(Math.round(progress.perFrameMs)));
      set({ ...task, progress, reached });
    }, again?.poses);
    const file = again ? null : { name, blob, recordedAt: await recordedAt(blob).catch(() => null) };
    unsaved = async () => {
      set({ ...task!, state: 'running', error: undefined, saving: { id: null } });
      try {
        const saved = await saveAnalysis(place, file, options, result, again?.id, id => set({ ...task!, saving: { id } }));
        unsaved = null;
        set(null);
        if (!saved.videoKept) notify({ text: t('The video could not be written into your folder. See that the disk has room and try again.') });
        // Another folder may have been opened meanwhile, on any screen
        const open = openHandle(), elsewhere = !!open && !await place.handle.isSameEntry(open).catch(() => true);
        if (elsewhere) notify({ text: t('The analysis is in the folder {name}, where it was begun.', { name: place.folder.name }) });
        return { ...saved, elsewhere };
      } catch (error) {
        const gone = error instanceof Gone;
        if (gone) unsaved = null;
        // i18n-ignore: a code
        set(gone ? null : { ...task!, state: 'failed', saving: undefined, error: { code: 'storage', message: failureOf(error).message } });
        return null;
      }
    };
  } catch (error) {
    const failure = failureOf(error);
    set(failure.code === 'cancelled' ? null : { ...task!, state: 'failed', error: { code: failure.code, message: failure.message } });
    return null;
  }
  return saveAgain();
}
