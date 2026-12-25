/**
 * The runner in 3D by inverse kinematics. A skeleton with bones of known
 * length hangs from the pelvis; for each frame the angles of its joints are found for
 * which its picture lies on the landmarks. Metres, from the camera: x right, y down,
 * z away.
 */
import { JOINTS, type Point3, type PoseFrame, runnerSeen, type WorldFrame } from './gait';
import { leastSquares } from './least-squares';
import type { Segments } from './segments';
import { gaussian, median } from './signal';

type Side = keyof typeof JOINTS;
const { left: L, right: R } = JOINTS;
const NOSE = 0;

/** Heights of joints below the top of the head, as shares of the height. */
const SHOULDERS_AT = 0.186, HIPS_AT = 0.53, NOSE_AT = 0.066;

/** Least and greatest angle: elevation (forward and back), azimuth (sideways). */
type Limits = [number, number, number, number];
interface Joint {
  landmark: number;        // -1 for the pelvis, which is no landmark
  parent: number;          // place in the list
  /** Fixed joints: where they are, seen from the parent. The others hang by `length` and turn. */
  offset?: number[];
  length: number;
  limits?: Limits;
  param: number;           // place of the two angles among the parameters
}

const PELVIS = 0, HIP = { left: 1, right: 2 };
const ROOT_PARAMS = 6;     // place of the pelvis x, y, z, and its turn about x, y, z

function buildTree(s: Segments): Joint[] {
  const joints: Joint[] = [];
  let param = ROOT_PARAMS;
  const fixed = (landmark: number, parent: number, offset: number[]) =>
    joints.push({ landmark, parent, offset, length: 0, param: -1 }) - 1;
  const turning = (landmark: number, parent: number, length: number, limits: Limits) =>
    joints.push({ landmark, parent, length, limits, param: (param += 2) - 2 }) - 1;

  const trunk = s.height * (HIPS_AT - SHOULDERS_AT);
  fixed(-1, -1, [0, 0, 0]);
  fixed(L.hip, PELVIS, [-s.hipWidth / 2, 0, 0]);
  fixed(R.hip, PELVIS, [s.hipWidth / 2, 0, 0]);
  const shoulder = {
    left: fixed(L.shoulder, PELVIS, [-s.shoulderWidth / 2, -trunk, 0]),
    right: fixed(R.shoulder, PELVIS, [s.shoulderWidth / 2, -trunk, 0]),
  };
  fixed(NOSE, PELVIS, [0, -s.height * (HIPS_AT - NOSE_AT), 0]);
  for (const side of ['left', 'right'] as Side[]) {
    const knee = turning(JOINTS[side].knee, HIP[side], s.thigh, [-3, 1.5, -1, 1]);
    const ankle = turning(JOINTS[side].ankle, knee, s.shank, [-0.3, 3, -0.5, 0.5]);
    turning(JOINTS[side].heel, ankle, s.height * 0.039, [-2, 2, -2, 2]);
    turning(JOINTS[side].toe, ankle, s.height * 0.052, [-2, 2, -2, 2]);
  }
  for (const side of ['left', 'right'] as Side[]) {
    const elbow = turning(JOINTS[side].elbow, shoulder[side], s.upperArm, [-3.14, 3.14, -3.14, 3.14]);
    turning(JOINTS[side].wrist, elbow, s.forearm, [-3, 0.3, -1, 1]);
  }
  return joints;
}

/** Forward kinematics: from the parameters to the places of the joints. */
class Skeleton {
  readonly joints: Joint[];
  readonly params: number;
  readonly places: Float64Array;            // x, y, z of each joint
  private readonly turns: Float64Array;     // 3×3 matrix of each joint, row by row

  constructor(segments: Segments) {
    this.joints = buildTree(segments);
    this.params = ROOT_PARAMS + 2 * this.joints.filter(j => !j.offset).length;
    this.places = new Float64Array(this.joints.length * 3);
    this.turns = new Float64Array(this.joints.length * 9);
  }

  pose(params: ArrayLike<number>) {
    for (let i = 0; i < this.joints.length; i++) this.place(i, params);
  }

  /** Places one joint; its parent has to be placed already. */
  place(i: number, params: ArrayLike<number>) {
    const { places, turns } = this;
    const { parent, offset, length, param } = this.joints[i];
    const t = i * 9, to = i * 3;
    if (parent < 0) {
      const cx = Math.cos(params[3]), sx = Math.sin(params[3]);
      const cy = Math.cos(params[4]), sy = Math.sin(params[4]);
      const cz = Math.cos(params[5]), sz = Math.sin(params[5]);
      turns[t] = cy * cz; turns[t + 1] = -cy * sz; turns[t + 2] = sy;
      turns[t + 3] = cx * sz + sx * sy * cz; turns[t + 4] = cx * cz - sx * sy * sz; turns[t + 5] = -sx * cy;
      turns[t + 6] = sx * sz - cx * sy * cz; turns[t + 7] = sx * cz + cx * sy * sz; turns[t + 8] = cx * cy;
      for (let k = 0; k < 3; k++) places[to + k] = params[k];
      return;
    }
    const p = parent * 9, from = parent * 3;
    if (offset) {
      for (let r = 0; r < 3; r++) {
        const row = p + r * 3;
        places[to + r] = places[from + r]
          + turns[row] * offset[0] + turns[row + 1] * offset[1] + turns[row + 2] * offset[2];
        for (let c = 0; c < 3; c++) turns[t + r * 3 + c] = turns[row + c];
      }
      return;
    }
    // Turned by the elevation about x, then by the azimuth about z; the bone hangs along y
    const ce = Math.cos(params[param]), se = Math.sin(params[param]);
    const ca = Math.cos(params[param + 1]), sa = Math.sin(params[param + 1]);
    for (let r = 0; r < 3; r++) {
      const row = p + r * 3;
      const a = turns[row], b = turns[row + 1], c = turns[row + 2];
      const along = -a * sa * ce + b * ca * ce + c * se;
      turns[t + r * 3] = a * ca + b * sa;
      turns[t + r * 3 + 1] = along;
      turns[t + r * 3 + 2] = a * sa * se - b * ca * se + c * ce;
      places[to + r] = places[from + r] + length * along;
    }
  }

  point(i: number): Point3 {
    return { x: this.places[i * 3], y: this.places[i * 3 + 1], z: this.places[i * 3 + 2] };
  }

  /** The way from a parent to a point, seen from the parent, of length 1; null when they meet. */
  directionFrom(i: number, target: Point3): [number, number, number] | null {
    const { x, y, z } = this.point(i);
    const way = [target.x - x, target.y - y, target.z - z];
    const length = Math.hypot(...way);
    if (length <= 0.001) return null;
    const t = this.turns.subarray(i * 9, i * 9 + 9);
    const seen = (c: number) => (t[c] * way[0] + t[c + 3] * way[1] + t[c + 6] * way[2]) / length;
    return [seen(0), seen(1), seen(2)];
  }
}

/** A camera nobody measured: about the field of view of a phone. */
interface Camera { focal: number; cx: number; cy: number }

// How much a residual weighs against a pixel of distance from a landmark
const LIKE_BEFORE = 20;        // per radian or metre away from the previous frame
const LEGS_SAME_DEPTH = 20;    // per metre
const LEGS_STRAIGHT = 5;       // per radian sideways
const DEPTH_AS_SEEN = 10;      // per metre

export interface Reconstruction {
  /** Only the frames where the skeleton could be placed. */
  frames: WorldFrame[];
  focal: number;               // pixels
}

export function reconstruct(poses: PoseFrame[], segments: Segments, width: number, height: number): Reconstruction {
  const seen = poses.filter(p => runnerSeen(p.score));
  const camera = { focal: Math.max(width, height) * 1.2, cx: width / 2, cy: height / 2 };
  if (!seen.length) return { frames: [], focal: camera.focal };
  const skeleton = new Skeleton(segments);
  const depths = gaussian(seen.map(p => depthOf(p, segments, camera)), Math.min(10, seen.length / 4));

  // A frame with too few landmarks takes the pose before it, only for the smoothing
  let previous: Float64Array | null = null;
  const found = seen.flatMap((pose, i) => {
    const solved = solveFrame(skeleton, pose, depths[i], previous, segments, camera);
    previous = solved ?? previous;
    return previous ? [{ index: pose.index, solved: solved !== null, params: previous }] : [];
  });

  // Smooth over the frames: first the angles, then the way of the pelvis
  const n = found.length;
  let params = found.map(f => Array.from(f.params));
  const smoothed = (columns: number[], sigma: number) => {
    for (const c of columns) gaussian(params.map(p => p[c]), sigma).forEach((v, i) => { params[i][c] = v; });
  };
  if (n >= 3) {
    smoothed(Array.from({ length: skeleton.params }, (_, c) => c), Math.min(2, n / 4));
    smoothed([0, 1], Math.min(3, n / 6));
    smoothed([2], Math.min(8, n / 3));   // one camera hardly sees the depth
  }

  const frames = found.map(({ index, solved }, i) => {
    skeleton.pose(params[i]);
    const landmarks: (Point3 | null)[] = new Array(23).fill(null);
    skeleton.joints.forEach((joint, k) => { if (joint.landmark >= 0) landmarks[joint.landmark] = skeleton.point(k); });
    return {
      solved, index, landmarks, midHip: skeleton.point(PELVIS),
      leftFoot: landmarks[L.heel], rightFoot: landmarks[R.heel],
      leftAnkle: landmarks[L.ankle], rightAnkle: landmarks[R.ankle],
    };
  }).filter(f => f.solved).map(({ solved: _, ...frame }) => frame);
  return { frames, focal: camera.focal };
}

/** Metres from the camera, by how large the runner looks. */
function depthOf(p: PoseFrame, segments: Segments, { focal }: Camera): number {
  const estimates: number[] = [];
  const middle = (ids: number[]) => {
    const seen = ids.filter(k => p.score[k] > 0.3);
    return seen.length ? [p.x, p.y].map(v => seen.reduce((s, k) => s + v[k], 0) / seen.length) : null;
  };
  const hips = middle([L.hip, R.hip]), shoulders = middle([L.shoulder, R.shoulder]);
  if (hips && shoulders) {
    const pixels = Math.hypot(shoulders[0] - hips[0], shoulders[1] - hips[1]);
    if (pixels > 5) estimates.push(focal * segments.height * (HIPS_AT - SHOULDERS_AT) / pixels);
  }
  const ankles = [L.ankle, R.ankle].filter(k => p.score[k] > 0.3);
  if (p.score[NOSE] > 0.3 && ankles.length) {
    const pixels = Math.abs(Math.max(0, ...ankles.map(k => p.y[k])) - p.y[NOSE]);
    if (pixels > 10) estimates.push(focal * segments.height * 0.913 / pixels);
  }
  return estimates.length ? median(estimates) : 3;
}

/** The parameters for which the picture of the skeleton lies on the landmarks; null with too few of them. */
function solveFrame(
  skeleton: Skeleton, pose: PoseFrame, depth: number, previous: Float64Array | null, segments: Segments, camera: Camera,
): Float64Array | null {
  const { joints, places } = skeleton;
  const { focal, cx, cy } = camera;
  const targets = joints.flatMap(({ landmark: k }, joint) => k >= 0 && pose.score[k] > 0.3
    ? [{ joint, x: pose.x[k], y: pose.y[k], weight: Math.sqrt(pose.score[k]) }] : []);
  if (targets.length < 6) return null;

  /** Distances from the landmarks to the picture of the skeleton as posed now, in weighted pixels. */
  const misses = (out: Float64Array) => {
    let r = 0;
    for (const { joint, x, y, weight } of targets) {
      const z = Math.max(places[joint * 3 + 2], 0.01);
      out[r++] = (focal * places[joint * 3] / z + cx - x) * weight;
      out[r++] = (focal * places[joint * 3 + 1] / z + cy - y) * weight;
    }
    return r;
  };

  let start = firstGuess(skeleton, pose, depth, segments, camera);
  if (previous) start = start.map((v, i) => 0.7 * previous[i] + 0.3 * v);
  else {
    // The width of the hips does not tell which way the runner is turned: try both
    const cost = (params: Float64Array) => {
      const out = new Float64Array(targets.length * 2);
      skeleton.pose(params);
      misses(out);
      return out.reduce((s, v) => s + v * v, 0);
    };
    const other = start.slice();
    other[4] = -other[4];
    if (cost(other) < cost(start)) start = other;
  }

  const lower = new Float64Array(skeleton.params), upper = new Float64Array(skeleton.params);
  const bound = (i: number, low: number, high: number) => { lower[i] = low; upper[i] = high; };
  bound(0, start[0] - 2, start[0] + 2);
  bound(1, start[1] - 2, start[1] + 2);
  bound(2, depth * 0.8, depth * 1.2);
  for (let i = 3; i < 6; i++) bound(i, -Math.PI, Math.PI);
  for (const { param, limits } of joints) if (limits) {
    bound(param, limits[0], limits[1]);
    bound(param + 1, limits[2], limits[3]);
  }
  start = start.map((v, i) => Math.min(Math.max(v, lower[i]), upper[i]));

  const jointOf = (landmark: number) => joints.findIndex(j => j.landmark === landmark);
  const pairs = (['knee', 'ankle', 'heel', 'toe'] as const).map(name => [jointOf(L[name]) * 3 + 2, jointOf(R[name]) * 3 + 2]);
  const sideways = [L.knee, L.ankle, R.knee, R.ankle].map(k => joints[jointOf(k)].param + 1);

  const residuals = (params: Float64Array, out: Float64Array) => {
    skeleton.pose(params);
    let r = misses(out);
    if (previous) for (let i = 0; i < params.length; i++) out[r++] = LIKE_BEFORE * (params[i] - previous[i]);
    for (const [left, right] of pairs) out[r++] = LEGS_SAME_DEPTH * (places[left] - places[right]);
    out[r++] = DEPTH_AS_SEEN * (params[2] - depth);
    for (const i of sideways) out[r++] = LEGS_STRAIGHT * params[i];
  };
  return leastSquares({
    residuals, start, lower, upper, maxEvaluations: 300,
    count: targets.length * 2 + (previous ? skeleton.params : 0) + pairs.length + 1 + sideways.length,
  }).x;
}

/** Bones laid towards their landmarks one after another, each at the depth of its parent. */
function firstGuess(
  skeleton: Skeleton, p: PoseFrame, depth: number, segments: Segments, { focal, cx, cy }: Camera,
): Float64Array {
  const params = new Float64Array(skeleton.params);
  const hips = [L.hip, R.hip].filter(k => p.score[k] > 0.3);
  const middle = (v: number[], otherwise: number) => hips.length ? hips.reduce((s, k) => s + v[k], 0) / hips.length : otherwise;
  params[0] = (middle(p.x, cx) - cx) / focal * depth;
  params[1] = (middle(p.y, cy) - cy) / focal * depth;
  params[2] = depth;
  params[4] = turnOf(p, focal * segments.hipWidth / depth);

  skeleton.joints.forEach(({ landmark: k, parent, param }, i) => {
    if (param >= 0 && p.score[k] > 0.3) {
      const { z } = skeleton.point(parent);
      const way = skeleton.directionFrom(parent, { x: (p.x[k] - cx) / focal * z, y: (p.y[k] - cy) / focal * z, z });
      if (way) {
        const elevation = Math.asin(Math.min(Math.max(way[2], -1), 1)), c = Math.cos(elevation);
        params[param] = elevation;
        if (Math.abs(c) > 0.01) params[param + 1] = Math.atan2(-way[0] / c, way[1] / c);
      }
    }
    skeleton.place(i, params);
  });
  return params;
}

/** Turn of the body about the vertical, by how narrow the hips look. */
function turnOf(p: PoseFrame, hipPixels: number): number {
  if (p.score[L.hip] < 0.3 || p.score[R.hip] < 0.3 || hipPixels < 1) return 0;
  const turn = Math.acos(Math.min(Math.abs(p.x[L.hip] - p.x[R.hip]) / hipPixels, 1));
  return p.z[L.hip] > p.z[R.hip] ? -turn : turn;
}
