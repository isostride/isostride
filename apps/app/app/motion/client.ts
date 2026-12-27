import type { AnalysisOptions, AnalysisResult, Answer, ChartsData, PoseFrame, Progress, Request } from '@isostride/core/motion';
import { msg } from '@isostride/core/i18n';
import { withPolicy } from '@/lib/client';

export class PipelineError extends Error {
  code: 'no-runner' | 'codec' | 'cancelled' | 'storage' | 'other';
  constructor(code: PipelineError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

/** One worker, one task at a time. Stopping ends the worker; the next task starts a new one. */
let worker: Worker | null = null;
let stop: (() => void) | null = null;

function ask<T extends Answer['type']>(request: Request, wanted: T, onProgress: (p: Progress) => void) {
  // i18n-ignore: 'other' is a code
  if (stop) throw new PipelineError('other', msg('Another analysis is running'));
  worker ??= withPolicy(() => new Worker(new URL('../../workers/motion/motion.worker.ts', import.meta.url), { type: 'module' }));
  const mine = worker;
  return new Promise<Extract<Answer, { type: T }>>((resolve, reject) => {
    const end = () => { mine.terminate(); worker = null; };
    // i18n-ignore: a code, never shown
    stop = () => { end(); reject(new PipelineError('cancelled', 'Cancelled')); };
    mine.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.type === 'progress') onProgress(data.progress);
      else if (data.type === 'failed') {
        // The graphics card may be lost, with all that was loaded there: the next task starts afresh
        if (data.code === 'other') end();
        reject(new PipelineError(data.code, data.message));
      }
      else if (data.type === wanted) resolve(data as Extract<Answer, { type: T }>);
    };
    // i18n-ignore: 'other' is a code
    mine.onerror = event => { end(); reject(new PipelineError('other', event.message || msg('The analysis stopped'))); };
    mine.postMessage(request);
  }).finally(() => { stop = null; });
}

export const analyseVideo = async (
  file: Blob, options: AnalysisOptions, onProgress: (p: Progress) => void, poses?: PoseFrame[],
): Promise<AnalysisResult> => {
  const { result } = await ask({ type: 'analyse', file, options, poses }, 'analysed', onProgress);
  // A depth map that failed may have taken the graphics card along: the next task starts afresh
  if (options.depth && !result.depth) { worker?.terminate(); worker = null; }
  return result;
};

export const renderOverlay = async (file: Blob, charts: ChartsData, label: string[], onProgress: (p: Progress) => void) =>
  (await ask({ type: 'overlay', file, charts, label }, 'rendered', onProgress)).video;

export const cancel = () => stop?.();
