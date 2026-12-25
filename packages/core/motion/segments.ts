/**
 * Lengths of the runner's bones: of an average body of the given height, corrected by
 * what the video shows.
 */
import { JOINTS, type PoseFrame, runnerSeen, SIDES } from './gait';
import { mean, percentile, round } from './signal';

/** Shares of the height (Winter 2009). */
export const AVERAGE = {
  shank: 0.247, thigh: 0.245, hip_width: 0.174, upper_arm: 0.186, forearm: 0.146, shoulder_width: 0.259,
};
type Measured = keyof typeof AVERAGE;

export interface Calibration {
  frontalFrame: number | null;   // where the widths were measured
  sideFrame: number | null;      // where the limbs were measured
  /** Shares of the height. */
  ratios: Partial<Record<Measured, number>>;
}

/** Metres. */
export interface Segments {
  height: number;
  shank: number;
  thigh: number;
  hipWidth: number;
  upperArm: number;
  forearm: number;
  shoulderWidth: number;
}

/** Lengths the runner gave, in centimetres. */
export type GivenSegments = Partial<Record<Exclude<Measured, 'shoulder_width'>, number>>;

/** Given lengths count first, then measured shares, then average ones. The width of the shoulders stays average. */
export function segmentsOf(heightCm: number, ratios: Calibration['ratios'] = {}, given: GivenSegments = {}): Segments {
  const height = heightCm / 100;
  const length = (name: keyof GivenSegments) =>
    given[name] ? given[name] / 100 : height * (ratios[name] ?? AVERAGE[name]);
  return {
    height, shank: length('shank'), thigh: length('thigh'), hipWidth: length('hip_width'),
    upperArm: length('upper_arm'), forearm: length('forearm'), shoulderWidth: height * AVERAGE.shoulder_width,
  };
}

const NOSE_TO_ANKLE = 0.887;   // of the height

/** Measures the widths where the runner faces the camera and the limbs where they are seen from the side. */
export function calibrate(poses: PoseFrame[], width: number): Calibration {
  const result: Calibration = { frontalFrame: null, sideFrame: null, ratios: {} };
  const seen = poses.filter(p => runnerSeen(p.score));
  if (seen.length < 3) return result;

  const { left: L, right: R } = JOINTS;
  const candidates = seen.map(pose => {
    const sure = mean([0, L.shoulder, R.shoulder, L.hip, R.hip, L.knee, R.knee, L.ankle, R.ankle].map(k => pose.score[k]));
    return {
      pose, sure,
      hips: Math.abs(pose.x[L.hip] - pose.x[R.hip]) / width,
      body: Math.abs((pose.y[L.ankle] + pose.y[R.ankle]) / 2 - pose.y[0]),
      quality: sure * 0.5 + straightness(pose) * 0.5,
    };
  }).filter(c => c.sure >= 0.4 && c.body >= 80);
  if (!candidates.length) return result;
  const best = (list: typeof candidates) => list.toSorted((a, b) => b.quality - a.quality).at(0);

  const measure = (name: Measured, pixels: number, body: number) => {
    const ratio = pixels / (body / NOSE_TO_ANKLE);
    if (ratio >= AVERAGE[name] * 0.5 && ratio <= AVERAGE[name] * 2) result.ratios[name] = round(ratio, 4);
  };
  const hips = candidates.map(c => c.hips);
  const wide = percentile(hips, 90), narrow = percentile(hips, 10);

  const frontal = best(candidates.filter(c => c.hips >= wide && c.hips > 0.04));
  if (frontal) {
    result.frontalFrame = frontal.pose.index;
    measure('hip_width', distance(frontal.pose, L.hip, R.hip), frontal.body);
    measure('shoulder_width', distance(frontal.pose, L.shoulder, R.shoulder), frontal.body);
  }
  const side = best(candidates.filter(c => c.hips <= narrow && c.hips < 0.03));
  if (side) {
    result.sideFrame = side.pose.index;
    for (const [name, from, to] of [
      ['shank', 'knee', 'ankle'], ['thigh', 'hip', 'knee'], ['upper_arm', 'shoulder', 'elbow'], ['forearm', 'elbow', 'wrist'],
    ] as const) {
      // Of the two limbs the one seen more surely
      const { score } = side.pose;
      const limbs = SIDES.map(s => ({ a: JOINTS[s][from], b: JOINTS[s][to] }))
        .map(l => ({ ...l, sure: (score[l.a] + score[l.b]) / 2 })).filter(l => l.sure > 0.5);
      if (!limbs.length) continue;
      const limb = limbs.reduce((x, y) => y.sure > x.sure ? y : x);
      measure(name, distance(side.pose, limb.a, limb.b), side.body);
    }
  }
  return result;
}

const distance = (p: PoseFrame, a: number, b: number) => Math.hypot(p.x[a] - p.x[b], p.y[a] - p.y[b]);

/** 1 for straight legs, 0 for knees bent to a right angle or more. */
function straightness(p: PoseFrame): number {
  return mean(SIDES.map(s => {
    const { hip, knee, ankle } = JOINTS[s];
    const lengths = distance(p, hip, knee) * distance(p, ankle, knee);
    if (lengths < 1e-6) return 0;
    const cosine = ((p.x[hip] - p.x[knee]) * (p.x[ankle] - p.x[knee]) + (p.y[hip] - p.y[knee]) * (p.y[ankle] - p.y[knee])) / lengths;
    return Math.max(0, Math.acos(Math.min(Math.max(cosine, -1), 1)) * 180 / Math.PI - 90) / 90;
  }));
}
