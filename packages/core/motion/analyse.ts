/** The analysis after the poses. */
import { chartsData, type ChartsData } from './charts';
import { framesCsv, runCsv } from './csv';
import { evaluate, type TechniqueEvaluation } from './evaluator';
import { analyseGait, type FrameMetrics, type PoseFrame, type RunMetrics, type Side, type View, type WorldFrame } from './gait';
import { reconstruct } from './ik';
import { calibrate, type Calibration, type GivenSegments, segmentsOf } from './segments';
import { round } from './signal';

export interface RunnerOptions {
  heightCm: number | null;
  segments?: GivenSegments;
  side?: Side | 'auto';
  view?: View | 'auto';
}

export interface Measured {
  run: RunMetrics;
  frames: FrameMetrics[];
  zoom?: number[];
  calibration: Calibration;
  /** The skeleton in 3D needs the height. */
  skeleton: { frames: WorldFrame[]; focal: number } | null;
}

export function measure(poses: PoseFrame[], width: number, height: number, runner: RunnerOptions): Measured {
  const { heightCm, segments, side, view } = runner;
  const calibration = calibrate(poses, width);
  const skeleton = heightCm
    ? reconstruct(poses, segmentsOf(heightCm, calibration.ratios, segments), width, height) : null;
  return { ...analyseGait(poses, { width, height, heightCm, side, view }, skeleton?.frames), calibration, skeleton };
}

export interface Report {
  run: RunMetrics;
  evaluation: TechniqueEvaluation;
  charts: ChartsData;
  tables: { frames: string; run: string };
}

/** What is shown and kept. */
export function report(
  poses: PoseFrame[], width: number, height: number, heightCm: number | null, measured: Measured,
): Report {
  const { run, frames, zoom, skeleton } = measured;
  // Without the height the shares are not used
  const calibration = heightCm ? measured.calibration : { ...measured.calibration, ratios: {} };
  return {
    run,
    evaluation: evaluate(run, frames),
    charts: chartsData({ poses, frames, zoom, run, skeleton, calibration, width, height, heightCm }),
    tables: {
      frames: framesCsv(frames, run.slow_motion),
      run: runCsv(run, {
        focal: skeleton && round(skeleton.focal, 1),
        solvedPercent: skeleton && frames.length ? round(skeleton.frames.length / frames.length * 100, 1) : null,
        calibration,
      }),
    },
  };
}
