/** The analysis after the poses. */
import { chartsData, type ChartsData } from './charts';
import { framesCsv, runCsv } from './csv';
import { evaluate, type TechniqueEvaluation } from './evaluator';
import { analyseGait, type FrameMetrics, type PoseFrame, type RunMetrics, type Side, type View } from './gait';
import type { ScoreOwn } from './score';
import { calibrate, type Calibration } from './segments';

export interface RunnerOptions {
  heightCm: number | null;
  side?: Side | 'auto';
  view?: View | 'auto';
}

export interface Measured {
  run: RunMetrics;
  frames: FrameMetrics[];
  zoom?: number[];
  calibration: Calibration;
}

export function measure(poses: PoseFrame[], width: number, height: number, runner: RunnerOptions): Measured {
  const { heightCm, side, view } = runner;
  return { ...analyseGait(poses, { width, height, heightCm, side, view }), calibration: calibrate(poses, width) };
}

export interface Report {
  run: RunMetrics;
  evaluation: TechniqueEvaluation;
  charts: ChartsData;
  tables: { frames: string; run: string };
}

/** What is shown and kept. */
export function report(
  poses: PoseFrame[], width: number, height: number, heightCm: number | null, measured: Measured, score?: ScoreOwn,
): Report {
  const { run, frames, zoom } = measured;
  // Without the height the shares are not used
  const calibration = heightCm ? measured.calibration : { ...measured.calibration, ratios: {} };
  return {
    run,
    evaluation: evaluate(run, frames, score),
    charts: chartsData({ poses, frames, zoom, run, calibration, width, height, heightCm }),
    tables: {
      frames: framesCsv(frames, run.slow_motion),
      run: runCsv(run, calibration),
    },
  };
}
