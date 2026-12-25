/** What the page and the worker say to each other. */
import type { ChartsData } from './charts';
import type { Report, RunnerOptions } from './analyse';
import type { PoseFrame } from './gait';
import type { ScoreOwn } from './score';

export interface AnalysisOptions extends RunnerOptions {
  /** Every n-th frame. */
  step: number;
  /** How sure the detector has to be that it sees a person, 0 to 1; its own value (settings.ts) where not given, as in analyses kept before it could be set. */
  personSure?: number;
  /** Seconds; to the end of the video when `to` is null. */
  from: number;
  to: number | null;
  /** What the runner set of the score (score.ts); the usual where not given. */
  score?: ScoreOwn;
  depth: boolean;
  strobe: boolean;
}

export const PHASES = ['models', 'pose', 'body', 'depth', 'strobe'] as const;
export type Phase = typeof PHASES[number];
export interface Progress {
  phase: Phase;
  done: number;
  total: number;
  perFrameMs?: number;
  /** These frames were looked at before, and it was not the runner who was found in them. */
  again?: boolean;
}

export interface AnalysisResult {
  report: Report;
  poses: PoseFrame[];
  video: { width: number; height: number; codec: string | null; fps: number; seconds: number };
  thumbnail: Blob;
  strobe: Blob | null;
  depth: Blob | null;
  backend: 'webgpu' | 'wasm';
}

export type Request =
  /** With `poses` the networks are not run again. */
  | { type: 'analyse'; file: Blob; options: AnalysisOptions; poses?: PoseFrame[] }
  | { type: 'overlay'; file: Blob; charts: ChartsData; label: string[] };

export type Answer =
  | { type: 'progress'; progress: Progress }
  | { type: 'analysed'; result: AnalysisResult }
  | { type: 'rendered'; video: Blob }
  | { type: 'failed'; message: string; code: 'no-runner' | 'codec' | 'other' };
