/** The analysis or the video that is being made. It goes on while other pages are looked at. */
import { useSyncExternalStore } from 'react';
import { type AnalysisOptions, recordedAt, Gone, type MotionPlace, saveAnalysis, type Saved, type ChartsData, type Phase, PHASES, type PoseFrame, type Progress } from '@isostride/core/motion';
import { analyseVideo, cancel, PipelineError, renderOverlay } from './client';
import { writePref } from './prefs';

export interface Task {
  /** Of an analysis that is measured anew. */
  id?: string;
  name: string;
  video: Blob;
  options: AnalysisOptions;
  progress: Progress | null;
  /** The furthest step begun; loading a network for a later step does not go back. */
  reached: Phase;
  state: 'running' | 'failed';
  error?: { code: PipelineError['code']; message: string };
}

/** The video with the skeleton of one analysis. */
export interface Rendering { id: string; share: number; problem?: string }

let task: Task | null = null, rendering: Rendering | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const changed = () => listeners.forEach(l => l());
function set(next: Task | null) { task = next; changed(); }
function setRendering(next: Rendering | null) { rendering = next; changed(); }
export const useTask = () => useSyncExternalStore(subscribe, () => task);
export const useRendering = () => useSyncExternalStore(subscribe, () => rendering);
/** The worker does one thing at a time. */
const busy = () => task?.state === 'running' || (rendering !== null && !rendering.problem);
export const useBusy = () => useSyncExternalStore(subscribe, busy);
if (typeof window !== 'undefined') addEventListener('beforeunload', e => { if (busy()) e.preventDefault(); });
export const clearTask = () => { if (task?.state === 'failed') set(null); };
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
): Promise<Saved | null> {
  if (busy()) return null;
  set({ id: again?.id, name, video: blob, options, progress: null, reached: 'models', state: 'running' });
  try {
    const result = await analyseVideo(blob, again?.hasDepth ? { ...options, depth: false } : options, progress => {
      if (!task) return;
      const reached = PHASES.indexOf(progress.phase) > PHASES.indexOf(task.reached) ? progress.phase : task.reached;
      if (progress.phase === 'pose' && progress.perFrameMs) writePref(FRAME_MS, String(Math.round(progress.perFrameMs)));
      set({ ...task, progress, reached });
    }, again?.poses);
    const saved = await saveAnalysis(place, again ? null : { name, blob, recordedAt: await recordedAt(blob).catch(() => null) }, options, result, again?.id);
    set(null);
    return saved;
  } catch (error) {
    const failure = failureOf(error);
    set(failure.code === 'cancelled' || error instanceof Gone ? null
      : { ...task!, state: 'failed', error: { code: failure.code, message: failure.message } });
    return null;
  }
}
