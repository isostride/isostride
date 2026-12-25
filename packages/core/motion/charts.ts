/** What the charts and the player show. The names are short, as they repeat in every row of the exported file. */
import { type FrameMetrics, type LandingTag, type PoseFrame, type RunMetrics, runnerSeen, type WorldFrame } from './gait';
import type { Calibration } from './segments';
import { round } from './signal';

export const JOINT_NAMES = [
  'nose', 'lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr', 'lhp', 'rhp', 'lkn', 'rkn', 'lan', 'ran', 'lhl', 'rhl', 'lft', 'rft',
] as const;
export type JointName = typeof JOINT_NAMES[number];
const LANDMARK: Record<JointName, number> = {
  nose: 0, lsh: 5, rsh: 6, lel: 7, rel: 8, lwr: 9, rwr: 10, lhp: 11, rhp: 12, lkn: 13, rkn: 14, lan: 15, ran: 16,
  lhl: 19, rhl: 22, lft: 17, rft: 20,
};

const SERIES = {
  kL: 'knee_angle_left', kR: 'knee_angle_right', hL: 'hip_angle_left', hR: 'hip_angle_right',
  aL: 'ankle_angle_left', aR: 'ankle_angle_right', trk: 'trunk_lean_angle', ankLean: 'ankle_lean_angle',
  armL: 'arm_angle_left', armR: 'arm_angle_right', vert: 'vertical_position', fLy: 'left_foot_y', fRy: 'right_foot_y',
  aswL: 'arm_swing_left', aswR: 'arm_swing_right', trot: 'trunk_rotation', hrot: 'hip_rotation',
  tsep: 'thigh_separation', pdrop: 'pelvic_drop',
} as const satisfies Record<string, keyof FrameMetrics>;
export type SeriesKey = keyof typeof SERIES;

/** Shares of the frame, how sure the network is, and metres where there is a 3D skeleton. */
export type Joint = [x: number, y: number, score: number] | [x: number, y: number, score: number, X: number, Y: number, Z: number];

/** z: how much larger the frame has to be made to show the runner in the size that `scaleX` and `scaleY` are for. */
export type Row = { f: number; t: number; z?: number }
  & Record<SeriesKey, number | null>
  & Partial<Record<JointName, Joint>>;

export interface GaitEvent {
  f: number;          // place in the rows
  s: LandingTag;
}

export interface ChartsData {
  rows: Row[];
  fps: number;
  scaleX?: number;    // centimetres in one width of the frame
  scaleY?: number;
  heightCm?: number;
  aspect: number;
  imgW: number;
  imgH: number;
  focalPx?: number;
  calibration?: { frontalFrame: number | null; sideFrame: number | null; segmentsCalibrated: number; ratios?: Calibration['ratios'] };
  /** Unit vector on the ground, along which the hips travel. */
  runDir?: [x: number, z: number];
  events?: GaitEvent[];
  /** Parts in slow motion, in seconds of the film as `t` of the rows: no time between two rows in them is that of the run. */
  slow?: RunMetrics['slow_motion'];
}

export interface ChartsInput {
  poses: PoseFrame[];
  frames: FrameMetrics[];
  zoom?: number[];
  run: RunMetrics;
  skeleton: { frames: WorldFrame[]; focal: number } | null;
  calibration: Calibration;
  width: number;
  height: number;
  heightCm: number | null;
}

const clean = (v: number | null) => v === null || !Number.isFinite(v) ? null : round(v, 3);

export function chartsData(input: ChartsInput): ChartsData {
  const { run, width, height, heightCm, skeleton, calibration } = input;
  const poses = new Map(input.poses.filter(p => runnerSeen(p.score)).map(p => [p.index, p]));
  const world = new Map(skeleton?.frames.map(w => [w.index, w.landmarks]));

  const rows = input.frames.map((m, i) => {
    const row = { f: m.frame_index, t: round(m.timestamp_ms / 1000, 6) } as Row;
    if (input.zoom) row.z = round(input.zoom[i], 4);
    for (const key in SERIES) row[key as SeriesKey] = clean(m[SERIES[key as SeriesKey]]);
    const pose = poses.get(m.frame_index), points = world.get(m.frame_index);
    if (pose) for (const name of JOINT_NAMES) {
      const k = LANDMARK[name], score = pose.score[k], point = points?.[k];
      if (score <= 0.2) continue;
      const seen = [round(pose.x[k] / width, 4), round(pose.y[k] / height, 4), round(score, 2)] as const;
      row[name] = point ? [...seen, round(point.x, 4), round(point.y, 4), round(point.z, 4)] : [...seen];
    }
    return row;
  });

  const data: ChartsData = {
    rows, fps: round(run.effective_fps, 4), aspect: round(width / height, 6), imgW: width, imgH: height,
  };
  if (run.scale_norm_to_cm) data.scaleY = round(run.scale_norm_to_cm, 6);
  if (run.scale_x_norm_to_cm) data.scaleX = round(run.scale_x_norm_to_cm, 6);
  if (heightCm !== null) data.heightCm = round(heightCm, 1);
  if (skeleton) data.focalPx = round(skeleton.focal, 1);
  const measured = Object.keys(calibration.ratios).length;
  if (heightCm && measured) data.calibration = {
    frontalFrame: calibration.frontalFrame, sideFrame: calibration.sideFrame,
    segmentsCalibrated: measured, ratios: calibration.ratios,
  };

  const hips = skeleton?.frames.flatMap(w => w.midHip ? [w.midHip] : []) ?? [];
  if (hips.length) {
    const dx = hips.at(-1)!.x - hips[0].x, dz = hips.at(-1)!.z - hips[0].z, length = Math.sqrt(dx * dx + dz * dz);
    if (length > 0.05) data.runDir = [round(dx / length, 6), round(dz / length, 6)];
  }

  if (run.landing_events.length) data.events = run.landing_events.map(([place, tag]) => ({ f: place, s: tag }));
  if (run.slow_motion.length) data.slow = run.slow_motion;
  return data;
}
