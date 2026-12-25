/** The exported tables: one line per frame, and one line for the whole run. */
import type { FrameMetrics, RunMetrics } from './gait';
import type { Calibration } from './segments';
import { round } from './signal';

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  // Without the pictures behind some words, which a spreadsheet may not show
  const text = typeof v === 'boolean' ? (v ? 'True' : 'False') : typeof v === 'object' ? JSON.stringify(v) : String(v).replace(/\s*[\p{Extended_Pictographic}\uFE0F]+/gu, '');
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

function csv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const names = Object.keys(rows[0]);
  return [names, ...rows.map(r => names.map(n => r[n]))].map(line => line.map(cell).join(',')).join('\n') + '\n';
}

/** Of a film that is in slow motion somewhere each frame says whether it is: the time between two such frames is not that of the run. */
export const framesCsv = (frames: FrameMetrics[], slow: RunMetrics['slow_motion'] = []) => csv(!slow.length ? frames : frames.map(f => {
  const at = round(f.timestamp_ms / 1000, 3);   // as in `slow`
  return { ...f, slow_motion: slow.some(([from, to]) => at >= from && at <= to) };
}));

export interface RunExtras {
  focal: number | null;
  solvedPercent: number | null;   // frames with a 3D skeleton
  calibration: Calibration;
}

export function runCsv(run: RunMetrics, { focal, solvedPercent, calibration }: RunExtras): string {
  return csv([{
    ...run,
    focal_length_px: focal,
    pnp_success_rate: solvedPercent,
    calibration_frontal_frame: calibration.frontalFrame,
    calibration_side_frame: calibration.sideFrame,
    calibration_segments: Object.keys(calibration.ratios).length,
    calibration_ratios: calibration.ratios,
  }]);
}
