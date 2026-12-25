/** From the landmarks of each frame to the metrics of the run. */
import { fillGaps, findPeaks, mean, median, parabolaAt, percentile, prominenceOf, round, savgol } from './signal';
import { brakingOf } from './braking';
import { contactOf, type FootAt, slopes } from './ground';
import { tempoOf } from './tempo';

export type Side = 'left' | 'right';
export type View = 'side' | 'front' | 'rear';

/** Landmarks of one frame, COCO-WholeBody numbering; x and y in pixels, z in metres. */
export interface PoseFrame {
  index: number;
  timestampMs: number;
  x: number[];
  y: number[];
  z: number[];
  score: number[];
}

export interface Point3 { x: number; y: number; z: number }

/** The same frame as a 3D engine places it, in metres. */
export interface WorldFrame {
  index: number;
  midHip: Point3 | null;
  leftFoot: Point3 | null;
  rightFoot: Point3 | null;
  leftAnkle: Point3 | null;
  rightAnkle: Point3 | null;
  /** By landmark number; null where the engine gives none. */
  landmarks: (Point3 | null)[] | null;
}

export interface GaitOptions {
  width: number;
  height: number;
  heightCm: number | null;  // of the runner
  side?: Side | 'auto';
  view?: View | 'auto';
}

const NOSE = 0;
export const JOINTS = {
  left: { shoulder: 5, elbow: 7, wrist: 9, hip: 11, knee: 13, ankle: 15, toe: 17, smallToe: 18, heel: 19 },
  right: { shoulder: 6, elbow: 8, wrist: 10, hip: 12, knee: 14, ankle: 16, toe: 20, smallToe: 21, heel: 22 },
};
export const SIDES = ['left', 'right'] as const;

/** Below this many analysed frames per second a step at 180 spm gets fewer than 4. */
export const MIN_CADENCE_FPS = 12;
/** Steps per minute of a run; outside them the steps were not followed. */
export const POSSIBLE_CADENCE = [120, 250] as const;

const FRAME_FIELDS = [
  'knee_angle_left', 'knee_angle_right', 'hip_angle_left', 'hip_angle_right',
  'ankle_angle_left', 'ankle_angle_right', 'trunk_lean_angle', 'ankle_lean_angle',
  'arm_angle_left', 'arm_angle_right', 'vertical_position',
  'left_foot_y', 'right_foot_y', 'left_foot_x', 'right_foot_x', 'hip_x', 'nose_y',
  'arm_swing_left', 'arm_swing_right', 'trunk_rotation', 'hip_rotation',
  'thigh_separation', 'pelvic_drop', 'tibia_angle_left', 'tibia_angle_right',
  'heel_toe_diff_left', 'heel_toe_diff_right', 'overstride_left', 'overstride_right',
] as const;
type FrameField = typeof FRAME_FIELDS[number];
export type FrameMetrics = { frame_index: number; timestamp_ms: number } & Record<FrameField, number | null>;

export type LandingTag = 'L' | 'R' | 'TL' | 'TR';   // landing and toe-off of a foot

const emptyRun = () => ({
  cadence_spm: null as number | null,
  avg_ground_contact_ms: null as number | null,
  avg_flight_time_ms: null as number | null,
  vertical_oscillation_norm: null as number | null,
  vertical_oscillation_cm: null as number | null,
  stride_length_cm: null as number | null,
  step_length_cm: null as number | null,
  leg_length_cm: null as number | null,
  scale_norm_to_cm: null as number | null,
  scale_x_norm_to_cm: null as number | null,
  avg_trunk_lean: null as number | null,
  avg_knee_angle_at_contact: null as number | null,
  avg_ankle_angle_at_contact: null as number | null,
  duty_factor: null as number | null,
  avg_landing_knee_angle: null as number | null,
  avg_landing_ankle_angle: null as number | null,
  avg_tibia_angle: null as number | null,
  avg_overstride_cm: null as number | null,
  pelvis_braking: null as number | null,         // in % of the speed of the run
  pelvis_braking_error: null as number | null,   // by which it may be off by chance
  foot_strike_pattern: null as string | null,
  knee_flexion_range: null as number | null,
  symmetry_knee: null as number | null,
  symmetry_ankle: null as number | null,
  symmetry_hip: null as number | null,
  symmetry_step_length: null as number | null,
  avg_arm_swing: null as number | null,
  avg_trunk_rotation_range: null as number | null,
  avg_hip_rotation_range: null as number | null,
  avg_thigh_separation: null as number | null,
  thigh_separation_range: null as number | null,
  avg_pelvic_drop: null as number | null,
  cadence_unreliable: false,
  camera_view: 'side' as View,
  scene_type: 'overground' as 'overground' | 'stationary',
  measurement_method: 'proportional' as 'proportional' | 'skeleton_3d',
  step_count: 0,
  landing_events: [] as [number, LandingTag][],   // places in the list of frame metrics
  /** Parts of the film in slow motion, in its seconds. No cadence and no times are taken from them. */
  slow_motion: [] as [from: number, to: number][],
  analysis_duration_s: 0,
  effective_fps: 0,
});
export type RunMetrics = ReturnType<typeof emptyRun>;

/** As the pose estimator of the pipeline: hips and knees have to be seen. */
export const runnerSeen = (score: number[]) =>
  (score[11] + score[12] + score[13] + score[14]) / 4 >= 0.3;

const degrees = (rad: number) => rad * 180 / Math.PI;
const present = <T>(v: T | null | undefined): v is T => v !== null && v !== undefined;
const averageOrNull = (v: number[], digits = 1) => v.length ? round(mean(v), digits) : null;
const middle = (a: Point3, b: Point3): Point3 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });

/** Angle at b, in degrees. */
function angleBetween(a: Point3, b: Point3, c: Point3): number {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z], v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const length = (w: number[]) => Math.sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]);
  return degrees(Math.acos(Math.min(Math.max(dot / (length(u) * length(v) + 1e-9), -1), 1)));
}

/** Angle of the way from a to b from the vertical, in degrees: above 0 where b is ahead on the way of the run. */
const leanForward = (a: Point3, b: Point3, facing: number) => degrees(Math.atan2(facing * (b.x - a.x), a.y - b.y));

/** A frame with x and y as shares of the image, as all thresholds expect them. `cut`: whether a point of a foot is below the picture. */
interface Landmarks { index: number; timestampMs: number; at: (k: number) => Point3; score: number[]; cut: (k: number) => boolean }

interface Gait { frames: FrameMetrics[]; run: RunMetrics; zoom?: number[] }

/**
 * Time is counted from the first frame, to a millionth of a ms: otherwise the last digits of the clock, which are others
 * with another start of it, would choose between two frames that are as good as each other. Where the film is in slow motion
 * it is the time of the runner that counts, and what is given back has the time of the film again.
 */
export function analyseGait(poses: PoseFrame[], options: GaitOptions, world: WorldFrame[] = []): Gait {
  const start = poses[0]?.timestampMs ?? 0, clock = new Map(poses.map(p => [p.index, p.timestampMs]));
  const found = analyseFromZero(poses.map(p => ({ ...p, timestampMs: round(p.timestampMs - start, 6) })), options, world);
  const frames = found.frames.map(f => ({ ...f, timestamp_ms: clock.get(f.frame_index)! }));
  const seconds = (place: number) => round(frames[place].timestamp_ms / 1000, 3);
  const run = { ...found.run, slow_motion: stretches(found.slow).map(([from, to]): [number, number] => [seconds(from), seconds(to)]) };
  return { frames, run, zoom: found.zoom };
}

/** Where the feet are against the hips, in heights of the picture. */
const feetOf = (seen: Landmarks[], aspect: number): FootAt[] => seen.flatMap(({ at, score, timestampMs: time }) => {
  if (![5, 6, 11, 12].every(k => score[k] > 0.4)) return [];
  return SIDES.map(s => JOINTS[s]).filter(j => score[j.heel] > 0.4 && score[j.toe] > 0.4).map(({ heel, toe }) =>
    ({ time, along: ((at(heel).x + at(toe).x) / 2 - (at(11).x + at(12).x) / 2) * aspect, down: Math.max(at(heel).y, at(toe).y) }));
});

/** From where to where in a list it is true. */
function stretches(list: boolean[]): [from: number, to: number][] {
  const found: [number, number][] = [];
  list.forEach((is, i) => { if (is) { if (list[i - 1]) found.at(-1)![1] = i; else found.push([i, i]); } });
  return found;
}

/**
 * A foot below the picture is put on its lower edge or a little beyond it, and the network is as sure of it as of others. That still
 * tells when it is down, but not how it lands. A share of the height.
 */
const EDGE = 0.002;

/** `slow`: of each frame, whether the film is in slow motion there. */
function analyseFromZero(poses: PoseFrame[], options: GaitOptions, world: WorldFrame[]): Gait & { slow: boolean[] } {
  const { width, height } = options, aspect = width / height;
  const film: Landmarks[] = poses.filter(p => runnerSeen(p.score)).map(p => ({
    index: p.index, timestampMs: p.timestampMs, score: p.score,
    at: k => ({ x: p.x[k] / width, y: p.y[k] / height, z: p.z[k] }), cut: k => k >= JOINTS.left.ankle && p.y[k] > height * (1 - EDGE),
  }));
  const run = emptyRun();
  if (!film.length) return { frames: [], run, slow: [] };
  run.analysis_duration_s = (film.at(-1)!.timestampMs - film[0].timestampMs) / 1000;

  const again = shownAgain(film, aspect), shots = film.filter(l => !again.has(l.index));
  run.camera_view = !options.view || options.view === 'auto' ? detectView(shots, aspect) : options.view;
  const pictures = run.camera_view === 'side' ? untangled(shots, aspect) : shots;
  const tempo = tempoOf(pictures.map(l => l.timestampMs), pictures.map(l => anklesApart(l, aspect)));
  const seen = tempo ? pictures.map((l, i) => ({ ...l, timestampMs: tempo.clock[i] })) : pictures, slow = tempo?.slow ?? pictures.map(() => false);
  run.scene_type = detectScene(seen);
  const facing = facings(seen, run.scene_type, aspect);
  const byIndex = new Map(world.map(w => [w.index, w]));
  const steady = steadied(seen, aspect), shown = steady?.seen ?? seen;
  const slope = steady && run.camera_view === 'side' ? slopes(shown.map(l => l.timestampMs), feetOf(shown, aspect)) : [];
  const frames = shown.map((l, i) => frameMetrics(l, run.camera_view, facing[i], aspect, slope[i] ?? 0, byIndex.get(l.index)));
  run.effective_fps = frameRate(poses.filter(p => !again.has(p.index)));
  measureRun(run, frames, options, { seen: shown, facing, slow, steady: !!steady, world: byIndex });
  return { frames, run, zoom: steady?.zoom, slow };
}

/**
 * How far the legs move from one frame to the next, in lengths of the trunk: within the first it is the same picture, beyond the
 * second another one. Slow motion that was filmed stays between them, frame after frame: 99 of 100 were above the first.
 */
const SAME = 0.012, ANOTHER = 0.05;

/**
 * The frames that only show the picture before them again, by their numbers: a film that was made slower afterwards, or brought to
 * a higher frame rate, has them. In them a foot would stand still in the air, and land in the middle of a picture.
 */
function shownAgain(film: Landmarks[], aspect: number): Set<number> {
  const again = new Set<number>(), moves = film.map((l, i) => i ? legsMove(film[i - 1], l, aspect) : 0);
  for (let from = 0, i = 1; i <= film.length; i++) {
    if (moves[i] < SAME) continue;
    // Between two pictures. Somebody who stands does not move either, but is not seen elsewhere at once
    if (Math.max(moves[from], moves[i] ?? 0) >= ANOTHER) for (const l of film.slice(from + 1, i)) again.add(l.index);
    from = i;
  }
  return again;
}

/** By how much the points of the legs move against the hips from one frame to another, the one in the middle of them. */
function legsMove(a: Landmarks, b: Landmarks, aspect: number): number {
  const p = trunkOf(a, aspect), q = trunkOf(b, aspect), joints = SIDES.flatMap(s => [JOINTS[s].knee, JOINTS[s].ankle, JOINTS[s].heel, JOINTS[s].toe]);
  const seen = joints.filter(k => a.score[k] > 0.4 && b.score[k] > 0.4);
  if (!p || !q || seen.length < 4) return Infinity;
  return median(seen.map(k => Math.hypot((b.at(k).x - q.x - a.at(k).x + p.x) * aspect, b.at(k).y - q.y - a.at(k).y + p.y))) / q.size;
}

/**
 * What it costs to leave a frame out, or to name its legs the other way round, in the way the legs go from frame to frame: the
 * mean of the points of a leg, both legs together, in lengths of the trunk. At 25 to 60 frames per second a frame of a real run
 * is a detour of up to 0.4, one with the legs taken for each other of 0.8 to 8.
 */
const LEFT_OUT = 0.6, MOST_LEFT_OUT = 3, NAMED_ANEW = 0.3, OTHER_NAME = 0.1;
/** With frames further apart a real foot turns back as fast. */
const CLOSE_MS = 45;
/**
 * Nearer to each other than this, both legs are put on one: in lengths of the trunk, the mean of their points. In 30 real films 46
 * frames were within 0.16 and hardly any up to 0.36, where the legs that pass each other begin. The leg in the air is no detour
 * for the other one when it lies on it for 3 frames of 60 a second, and the contact then ended there. Who runs on the spot has
 * them on each other in every step: there the feet are never this far apart along the ground.
 */
const ON_ONE = 0.2, STRIDES = 0.7;

const LEGS = { left: [JOINTS.left.knee, JOINTS.left.ankle, JOINTS.left.heel, JOINTS.left.toe], right: [JOINTS.right.knee, JOINTS.right.ankle, JOINTS.right.heel, JOINTS.right.toe] };
const OTHER = { left: 'right', right: 'left' } as const;

/**
 * While the legs pass each other the network now and then takes one for the other, or puts both on one: mostly for a frame, and
 * in some films in every stride, in the middle of the contact, where knee and ankle are read. Two frames of 224 changed the mean
 * knee by 10°. So of all ways through the film the shortest for the legs is taken, on which frames may be left out, and legs
 * named the other way round. In a frame left out the legs count as not seen.
 */
function untangled(film: Landmarks[], aspect: number): Landmarks[] {
  interface Way { at: number; crossed: boolean; cost: number; from: Way | null }
  const legs = film.map(l => legsOf(l, aspect)), times = film.map(l => l.timestampMs);
  const strides = legs.map(l => l?.left[1] && l.right[1] ? Math.abs(l.left[1].x - l.right[1].x) : null).filter(present);
  const runs = strides.length > 0 && percentile(strides, 90) > STRIDES, one = legs.map(l => runs && !!l && onOne(l));
  // By the time, not by the frame: at 240 a second legs exchanged for a quarter of a second cost more than the way there and back
  const otherName = OTHER_NAME * Math.min(1, median(times.slice(1).map((t, i) => t - times[i])) / 16);
  const best: Way[][] = [];   // that ends in each frame, with its legs as they are named and the other way round
  const cheaper = (a: Way, b: Way) => b.cost < a.cost ? b : a, close = (i: number, j: number) => times[j] - times[i] <= CLOSE_MS * (j - i);
  // At the ends nothing shows that the legs came back, so a frame there has to be further off
  const beyond = (i: number, j: number) => j - i <= MOST_LEFT_OUT && close(i, j) ? 2 * (j - i) * LEFT_OUT : Infinity;
  for (let i = 0; i < film.length; i++) best.push([false, true].map(crossed => {
    let way: Way = { at: i, crossed, cost: beyond(0, i), from: null };
    for (let j = i - 1, out = 0; j >= 0 && out <= MOST_LEFT_OUT; out += one[j--] ? 0 : 1) {
      const pause = times[i] - times[j] > PAUSE_MS;
      if (j < i - 1 && (pause || !close(j, i))) break;
      for (const from of best[j]) {
        const anew = from.crossed !== crossed;
        if (anew && !pause && !close(j, i)) continue;
        const moved = pause ? 0 : apart(legs[j], legs[i], anew) + (anew ? NAMED_ANEW * (i - j) : 0);
        way = cheaper(way, { at: i, crossed, cost: from.cost + moved + out * LEFT_OUT, from });
      }
    }
    return { ...way, cost: way.cost + (crossed ? otherName : 0) + (one[i] ? 5 * LEFT_OUT : 0) };
  }));
  const named = new Map<number, boolean>(), ends = best.slice(-1 - MOST_LEFT_OUT).flat();
  let way: Way | null = ends.map(w => ({ ...w, cost: w.cost + beyond(w.at, film.length - 1) })).reduce(cheaper);
  for (; way; way = way.from) named.set(way.at, way.crossed);
  const all = (s: Side) => [...LEGS[s], JOINTS[s].smallToe];
  const other = new Map(all('left').flatMap((k, n) => [[k, all('right')[n]], [all('right')[n], k]]));
  return film.map((l, i) => {
    const crossed = named.get(i);
    if (crossed === undefined) return { ...l, score: l.score.map((s, k) => other.has(k) ? 0 : s) };
    const name = (k: number) => other.get(k) ?? k;
    return crossed ? { ...l, at: k => l.at(name(k)), cut: k => l.cut(name(k)), score: l.score.map((_, k) => l.score[name(k)]) } : l;
  });
}

/** The points of the legs against the hips, in lengths of the trunk. */
type Legs = Record<Side, ({ x: number; y: number } | null)[]>;
function legsOf(l: Landmarks, aspect: number): Legs | null {
  const trunk = trunkOf(l, aspect);
  if (!trunk) return null;
  const leg = (s: Side) => LEGS[s].map(k => l.score[k] > 0.4 ? { x: (l.at(k).x - trunk.x) * aspect / trunk.size, y: (l.at(k).y - trunk.y) / trunk.size } : null);
  return { left: leg('left'), right: leg('right') };
}

/** Whether both legs lie on one. */
function onOne({ left, right }: Legs): boolean {
  const between = left.map((p, n) => { const q = right[n]; return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : null; }).filter(present);
  return between.length > 2 && mean(between) < ON_ONE;
}

/** How far both legs go from one frame to another, `crossed`: if left and right are named the other way round in one of them. */
function apart(a: Legs | null, b: Legs | null, crossed: boolean): number {
  // Where too little is seen to compare, a leg keeps its name
  if (!a || !b) return crossed ? Infinity : 0;
  const ways = SIDES.flatMap(s => a[s].map((p, n) => { const q = b[crossed ? OTHER[s] : s][n]; return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : null; })).filter(present);
  return ways.length > 2 ? 2 * mean(ways) : crossed ? Infinity : 0;
}

/** The middle of the hips, and the length of the trunk in heights of the picture. Null where it is not seen. */
function trunkOf({ at, score }: Landmarks, aspect: number): { x: number; y: number; size: number } | null {
  if (![5, 6, 11, 12].every(k => score[k] > 0.4)) return null;
  const shoulders = middle(at(5), at(6)), { x, y } = middle(at(11), at(12));
  const size = Math.hypot((shoulders.x - x) * aspect, shoulders.y - y);
  return size > 0.005 ? { x, y, size } : null;
}

/** How much lower the left ankle is than the right one, in lengths of the trunk: neither a camera that shakes nor a runner who comes nearer changes it. */
function anklesApart(l: Landmarks, aspect: number): number | null {
  const trunk = trunkOf(l, aspect), left = JOINTS.left.ankle, right = JOINTS.right.ankle;
  return trunk && l.score[left] > 0.4 && l.score[right] > 0.4 ? (l.at(left).y - l.at(right).y) / trunk.size : null;
}

/**
 * Frames per second by the usual time between frames: the average is off in a video
 * recorded partly at 60 and partly at 30. Rounded, because 29.9999 would lose
 * a frame where windows are cut to whole frames. 0 when there is only one frame.
 */
function frameRate(poses: PoseFrame[]): number {
  const gap = poses.length < 2 ? 0 : median(poses.slice(1).map((p, i) => p.timestampMs - poses[i].timestampMs));
  return gap > 0 ? round(1000 / gap, 3) : 0;
}

// ── What kind of video it is ─────────────────────────────────────────────────

/**
 * How wide the shoulders are, as a share of the trunk, on a runner who counts as seen from the side. Seen right from the
 * side it is 0.15 to 0.35, as the shoulders turn with the steps; at an angle that still shows the stride about 0.5, and from
 * the front or the back 0.6 to 0.9.
 */
const SIDE_SPREAD = 0.55;

function detectView(seen: Landmarks[], aspect: number): View {
  const spreads: number[] = [], lefts: number[] = [];
  for (const { at, score } of seen) {
    if (![5, 6, 11, 12].every(k => score[k] > 0.3)) continue;
    const trunk = Math.abs((at(11).y + at(12).y) / 2 - (at(5).y + at(6).y) / 2);
    if (trunk > 0.01) {
      spreads.push(Math.abs(at(5).x - at(6).x) * aspect / trunk);
      lefts.push(at(5).x - at(6).x + at(11).x - at(12).x);
    }
  }
  // From the side the shoulders nearly overlap
  if (!spreads.length || median(spreads) < SIDE_SPREAD) return 'side';
  // Who faces the camera has the left side on its right. The nose does not tell: it may be out of the picture
  return median(lefts) > 0 ? 'front' : 'rear';
}

const hipPlaces = (seen: Landmarks[]) =>
  seen.filter(({ score }) => score[11] > 0.3 && score[12] > 0.3).map(({ at }) => (at(11).x + at(12).x) / 2);

/** Does the runner cross the frame, or stay in place (treadmill, tracking camera)? */
function detectScene(seen: Landmarks[]): RunMetrics['scene_type'] {
  const hips = hipPlaces(seen);
  if (hips.length < 10) return 'overground';
  return Math.max(...hips) - Math.min(...hips) > 0.25 ? 'overground' : 'stationary';
}

/** +1 when clearly more of the numbers are above 0, -1 when below, 0 when they do not tell. */
function most(numbers: number[]): number {
  const above = numbers.filter(v => v > 0).length / numbers.length;
  return !numbers.length || Math.abs(above - 0.5) < 0.2 ? 0 : above > 0.5 ? 1 : -1;
}

/** Where the joints of a leg are, in heights of the picture, for each leg on which all of them are seen. */
const legs = (seen: Landmarks[], aspect: number, ...joints: (keyof typeof JOINTS.left)[]) =>
  seen.flatMap(({ at, score }) => SIDES.map(s => joints.map(j => JOINTS[s][j])).filter(leg => leg.every(k => score[k] > 0.4))
    .map(leg => leg.map(k => ({ x: at(k).x * aspect, y: at(k).y }))));

/**
 * +1 for a runner who faces right in the image, -1 for left, 0 when the legs do not tell. A knee bends one way only: in videos
 * from the side it told right in 97 to 100% of the frames. A foot that is lifted up behind points anywhere, which in fast
 * runners was up to every fifth.
 */
function wayOfLegs(seen: Landmarks[], aspect: number): number {
  // How far the knee stands out from the line from the hip to the ankle, as a share of that line
  const knees = legs(seen, aspect, 'hip', 'knee', 'ankle').map(([hip, knee, ankle]) => {
    const x = ankle.x - hip.x, y = ankle.y - hip.y;
    return ((knee.x - hip.x) * y - (knee.y - hip.y) * x) / (x * x + y * y);
  }).filter(out => Math.abs(out) > 0.05);
  const feet = legs(seen, aspect, 'heel', 'toe').filter(([heel, toe]) => Math.abs(toe.x - heel.x) > Math.abs(toe.y - heel.y));
  return most(knees) || most(feet.map(([heel, toe]) => toe.x - heel.x));
}

/** Where the hips go in the image, 0 when they hardly move. A camera that goes along may be faster than the runner. */
function wayOfHips(seen: Landmarks[], least: number, frames = 10): number {
  const hips = hipPlaces(seen), way = hips.length < frames ? 0 : hips.at(-1)! - hips[0];
  return Math.abs(way) > least ? Math.sign(way) : 0;
}

/** Longer than this without the runner, and what comes after is another part of the run. No whole number of frames takes just this long. */
const PAUSE_MS = 500.3;
/** Whether the runner is seen all the way between two places in a list of frames. */
const unbroken = (times: number[], from: number, to: number) => {
  for (let i = from; i < to; i++) if (times[i + 1] - times[i] > PAUSE_MS) return false;
  return true;
};

/**
 * For each frame, +1 for a runner who goes right in the image, -1 for left and 0 when nothing tells. Who left the picture may
 * come back the other way.
 */
function facings(seen: Landmarks[], scene: RunMetrics['scene_type'], aspect: number): number[] {
  const whole = wayOfLegs(seen, aspect) || (scene === 'overground' ? wayOfHips(seen, 0, 2) : 0), out: number[] = [];
  if (scene !== 'overground') return seen.map(() => whole);
  for (let from = 0, i = 1; i <= seen.length; i++) {
    if (i < seen.length && seen[i].timestampMs - seen[i - 1].timestampMs <= PAUSE_MS) continue;
    const part = from === 0 && i === seen.length ? [] : seen.slice(from, i);
    out.push(...Array<number>(i - from).fill(wayOfLegs(part, aspect) || wayOfHips(part, 0.1) || whole));
    from = i;
  }
  return out;
}

// ── A runner who comes nearer ────────────────────────────────────────────────

/** Length of the trunk of a steadied runner, as a share of the height of the frame. */
const TRUNK = 0.24;
/**
 * Long enough to hold some steps, so that the bounce of a step is not taken for the way of the runner. What is further away
 * weighs less, down to nothing at the ends: a window with hard ends took up to 17% of the bounce for the way at 150 to 200
 * steps per minute, this one 2.5%, and a frame right on its end counted or not by how its time was rounded.
 */
const TREND_MS = 1400;
const weightAt = (share: number) => (1 - (2 * share) ** 2) ** 2;   // of a value so far from the middle, in windows

/**
 * The runner as a camera sees them that goes along and keeps them the same size. In the frame
 * itself a runner who comes nearer sinks and grows, which hides the steps and passes for bounce.
 * With how much larger each frame had to be made for it. Null where the trunk is seen too
 * seldom to tell the size.
 */
function steadied(seen: Landmarks[], aspect: number): { seen: Landmarks[]; zoom: number[] } | null {
  const times = seen.map(l => l.timestampMs), trunk = seen.map(l => trunkOf(l, aspect));
  if (trunk.filter(present).length < Math.max(5, seen.length / 2)) return null;
  // The size goes with 1 / distance, so its inverse is as even as the run
  const near = trend(times, trunk.map(t => t && 1 / t.size));
  const x = trend(times, trunk.map(t => t && t.x)), y = trend(times, trunk.map(t => t && t.y));
  const zoom = near.map(n => TRUNK * n);
  return {
    zoom, seen: seen.map((l, i) => ({
      ...l, at: k => { const p = l.at(k); return { x: 0.5 + (p.x - x[i]) * zoom[i], y: 0.5 + (p.y - y[i]) * zoom[i], z: p.z }; },
    })),
  };
}

/** Each value on the parabola that fits those around it best, over the part of the run it is in. */
function trend(times: number[], values: (number | null)[]): number[] {
  const known = values.flatMap((v, i) => v === null ? [] : [i]), part: number[] = [];
  times.forEach((t, i) => part.push(i === 0 ? 0 : part[i - 1] + (t - times[i - 1] > PAUSE_MS ? 1 : 0)));
  let from = 0;
  return times.map((t, i) => {
    while (times[known[from]] <= t - TREND_MS / 2) from++;
    const around: number[] = [];
    for (let k = from; k < known.length && times[known[k]] < t + TREND_MS / 2; k++) if (part[known[k]] === part[i]) around.push(known[k]);
    if (!around.length) return values[known.reduce((a, b) => Math.abs(times[b] - t) < Math.abs(times[a] - t) ? b : a)]!;
    // Beyond the places where it is known it stays: a parabola that goes on made a runner up to 13 times too large, or turned them over
    const at = Math.min(Math.max(t, times[around[0]]), times[around.at(-1)!]);
    const away = around.map(j => (times[j] - at) / TREND_MS);
    return parabolaAt(away, around.map(j => values[j]!), away.map(weightAt));
  });
}

// ── One frame ────────────────────────────────────────────────────────────────

/** `slope`: how much further down the ground is for each step to the right. */
function frameMetrics(l: Landmarks, view: View, facing: number, aspect: number, slope: number, world?: WorldFrame): FrameMetrics {
  const m = Object.fromEntries(FRAME_FIELDS.map(f => [f, null])) as Record<FrameField, number | null>;
  const { at, score, cut } = l;
  const visible = (...ids: number[]) => ids.every(k => score[k] > 0.4), whole = (...ids: number[]) => visible(...ids) && !ids.some(cut);
  // Angles in the picture need one unit across and up
  const flat = (k: number): Point3 => ({ x: at(k).x * aspect, y: at(k).y, z: 0 });
  const lean = (a: Point3, b: Point3) => leanForward(a, b, facing || 1);
  const side = view === 'side';
  /** What is ahead and what behind can be told. */
  const ahead = side && facing !== 0;
  // From the side the picture shows how a joint bends, and the depth is only a guess. From the
  // front it is the other way round: a bent knee looks straight, so only the 3D skeleton tells
  const at3 = (k: number) => side ? flat(k) : world?.landmarks?.[k] ?? flat(k);
  const shown = side || !!world?.landmarks;
  /** Of the upper arm from the trunk, forward above 0. */
  const armSwing = ({ shoulder, elbow, hip }: typeof JOINTS.left) => {
    if (!visible(shoulder, elbow, hip)) return null;
    const swing = lean(flat(hip), flat(shoulder)) - lean(flat(elbow), flat(shoulder));
    return swing > 180 ? swing - 360 : swing < -180 ? swing + 360 : swing;
  };
  const angle = (a: number, b: number, c: number) => shown && whole(a, b, c) ? angleBetween(at3(a), at3(b), at3(c)) : null;

  const { left: L, right: R } = JOINTS, hipsX = (at(L.hip).x + at(R.hip).x) / 2;
  for (const s of SIDES) {
    const j = JOINTS[s];
    m[`knee_angle_${s}`] = angle(j.hip, j.knee, j.ankle);
    m[`hip_angle_${s}`] = angle(j.shoulder, j.hip, j.knee);
    m[`ankle_angle_${s}`] = angle(j.knee, j.ankle, j.toe);
    m[`arm_angle_${s}`] = angle(j.shoulder, j.elbow, j.wrist);
    m[`arm_swing_${s}`] = side ? armSwing(j) : angle(j.elbow, j.shoulder, j.hip);
    if (visible(j.heel, j.toe)) {
      // As if the ground were level, about the place under the hips
      const down = (k: number) => at(k).y - slope * (at(k).x - hipsX) * aspect;
      m[`${s}_foot_y`] = Math.max(down(j.heel), down(j.toe));
      m[`${s}_foot_x`] = (at(j.heel).x + at(j.toe).x) / 2;
      if (side && whole(j.heel, j.toe)) m[`heel_toe_diff_${s}`] = down(j.heel) - down(j.toe);
    }
    if (ahead && whole(j.knee, j.ankle)) m[`tibia_angle_${s}`] = lean(flat(j.ankle), flat(j.knee));
    // Not of the hip of that leg: with the camera a little ahead of the runner the far hip is up to 17 cm ahead of the near one in the
    // picture, while both feet land near the middle. In 57 films the near foot then landed 9 cm further ahead than the far one, this way 2
    if (ahead && whole(j.ankle, L.hip, R.hip)) m[`overstride_${s}`] = facing * (at(j.ankle).x - hipsX);
  }

  if (visible(L.shoulder, R.shoulder)) {
    if (visible(L.hip, R.hip)) {
      if (ahead) m.trunk_lean_angle = lean(middle(flat(L.hip), flat(R.hip)), middle(flat(L.shoulder), flat(R.shoulder)));
      m.vertical_position = middle(at(L.hip), at(R.hip)).y;
    }
    if (ahead && whole(L.ankle, R.ankle))
      m.ankle_lean_angle = lean(middle(flat(L.ankle), flat(R.ankle)), middle(flat(L.shoulder), flat(R.shoulder)));
    if (!side) m.trunk_rotation = degrees(Math.atan2(at(R.shoulder).z - at(L.shoulder).z, 0.38));
  }
  if (visible(L.hip, R.hip)) {
    m.hip_x = hipsX;
    // From the side the shoulders are one behind the other, where their depth is mostly noise
    if (!side) m.hip_rotation = degrees(Math.atan2(at(R.hip).z - at(L.hip).z, 0.32));
    m.pelvic_drop = at(R.hip).y - at(L.hip).y;
    if (shown && visible(L.knee, R.knee))
      m.thigh_separation = angleBetween(at3(L.knee), middle(at3(L.hip), at3(R.hip)), at3(R.knee));
  }
  if (visible(NOSE)) m.nose_y = at(NOSE).y;

  return { frame_index: l.index, timestamp_ms: l.timestampMs, ...m };
}

// ── The whole run ────────────────────────────────────────────────────────────

/** Where the feet were down, in places of the list of frame metrics. */
interface Contacts {
  side: Side;
  peaks: Record<Side, number[]>;   // foot at its lowest, anywhere in the contact
  stances: Record<Side, (number | null)[]>;   // the middle of the stance of each, between two frames
  landings: number[];              // initial contacts of the main side
}

/** What is known of each frame besides its metrics, and whether the runner is steadied in them. */
interface Film { seen: Landmarks[]; facing: number[]; slow: boolean[]; steady: boolean; world: Map<number, WorldFrame> }

function measureRun(run: RunMetrics, frames: FrameMetrics[], options: GaitOptions, { seen, facing, slow, steady, world }: Film) {
  const { heightCm } = options;
  const fps = run.effective_fps;
  const side = run.camera_view === 'side';
  const even = evenly(frames, slow), values = (field: FrameField) => even.map(f => f[field]).filter(present);
  const smooth = (v: number[]) => smoothed(v, fps);

  run.cadence_unreliable = fps < MIN_CADENCE_FPS;

  const raw = {
    left: fillGaps(frames.map(f => f.left_foot_y)),
    right: fillGaps(frames.map(f => f.right_foot_y)),
  };
  const foot = { left: smooth(raw.left), right: smooth(raw.right) };
  // In time, not in frames, whose rate may change in a video. Half a frame less, so
  // that whole frames are not lost to rounding.
  const times = frames.map(f => f.timestamp_ms);
  const distance = (Math.max(Math.trunc(fps * 0.45), 4) - 0.5) * 1000 / fps;
  const peaksOf = (y: number[]) =>
    findPeaks(y, { times, distance, prominence: 0.015, height: percentile(y, 55) });
  const peaks = { left: peaksOf(foot.left), right: peaksOf(foot.right) };

  /**
   * The frames that show the foot and the hips: over those filled in between, a foot hidden from one contact to the next would seem to
   * stand all the time.
   */
  const footSeen = (s: Side) => {
    const at = frames.flatMap((f, i) => f[`${s}_foot_x`] === null || f[`${s}_foot_y`] === null || f.hip_x === null ? [] : [i]);
    const along = at.map(i => (frames[i][`${s}_foot_x`]! - frames[i].hip_x!) * options.width / options.height);
    return { at, times: at.map(i => times[i]), down: at.map(i => raw[s][i]), along };
  };
  const shown = { left: footSeen('left'), right: footSeen('right') };
  const contactSeen = (s: Side, lowest: number) => {
    const { at, times, down, along } = shown[s];
    const { left, right } = contactOf(times, down, along, at.reduce((best, i, k) => Math.abs(i - lowest) < Math.abs(at[best] - lowest) ? k : best, 0));
    const place = (k: number) => { const i = Math.floor(k); return at[i] + (k - i) * ((at[i + 1] ?? at[i]) - at[i]); };
    return { left: place(left), right: place(right) };
  };
  // From the front a foot on the ground does not go back, but down in the picture
  const ground: Ground = (s, peak) => side && steady && shown[s].at.length
    ? contactSeen(s, lowestAt(raw[s], peak)) : lowOf(raw[s], foot[s], peak);
  // Somebody who stands has more than one lowest place in a contact
  for (const s of SIDES) peaks[s] = peaks[s].filter((p, i, all) => i === 0 || ground(s, p).left > ground(s, all[i - 1]).right);
  run.landing_events = landingEvents(peaks, ground);
  const whole = wholeContacts(frames, fps, foot, peaks, ground);
  const stances = (s: Side) => whole[s].map(p => prominenceOf(foot[s], p).prominence < CLEAR || !lasts(frames, ground(s, p)) ? null : stanceOf(frames, fps, facing, s, ground(s, p)));
  const under = { left: stances('left'), right: stances('right') };
  const main = options.side === 'left' || options.side === 'right' ? options.side : betterSeen(whole, under, facing);
  const contacts: Contacts = { side: main, peaks: whole, stances: under, landings: [] };
  measureCadence(run, frames, stepsOf(frames, contacts.peaks, ground, fps), slow);
  run.step_count = stepsOf(frames, peaks, ground, fps).length;
  const overstride = measureContacts(run, frames, foot[main], contacts, slow, ground);

  // Centimetres, from the runner's height: the nose is at about 92.5% of it
  const noses = values('nose_y');
  const feet = [...values('left_foot_y'), ...values('right_foot_y')];
  if (heightCm && noses.length > 5 && (values('left_foot_y').length > 5 || values('right_foot_y').length > 5)) {
    const body = percentile(feet, 90) - percentile(noses, 10);
    if (body > 0.01) {
      run.scale_norm_to_cm = heightCm * 0.925 / body;
      run.leg_length_cm = round(heightCm * 0.47, 1);
      run.scale_x_norm_to_cm = run.scale_norm_to_cm * (options.width / options.height);
    }
  }
  if (overstride !== null && run.scale_x_norm_to_cm)
    run.avg_overstride_cm = round(overstride * run.scale_x_norm_to_cm, 1);

  const hips = values('vertical_position');
  // Less than two steps show only a part of the bounce and of the swing of the arms
  if (hips.length > 5 && run.step_count > 1) {
    const y = smoothed(hips, fps, BOUNCE_S);
    run.vertical_oscillation_norm = percentile(y, 90) - percentile(y, 10);
    if (run.scale_norm_to_cm !== null)
      run.vertical_oscillation_cm = round(run.vertical_oscillation_norm * run.scale_norm_to_cm, 1);
  }
  run.avg_trunk_lean = averageOrNull(values('trunk_lean_angle'));

  measureMidStance(run, frames, foot[main], contacts, side);
  measureSymmetry(run, frames, contacts, side);
  run.foot_strike_pattern = strikePattern(frames, seen, contacts, ground);
  if (side && steady && !run.cadence_unreliable) measureBraking(run, frames, seen, facing, contacts, ground);

  const spread = (v: number[]) => v.length > 5 ? round(percentile(v, 95) - percentile(v, 5), 1) : null;
  // From one end of the swing to the other, so that an arm held still has none
  if (run.step_count > 1) run.avg_arm_swing = averageOrNull([spread(values('arm_swing_left')), spread(values('arm_swing_right'))].filter(present));
  run.avg_trunk_rotation_range = spread(values('trunk_rotation'));
  run.avg_hip_rotation_range = spread(values('hip_rotation'));
  const thighs = values('thigh_separation');
  if (thighs.length) {
    run.avg_thigh_separation = averageOrNull(thighs);
    run.thigh_separation_range = round(Math.max(...thighs) - Math.min(...thighs), 1);
  }
  const drops = values('pelvic_drop'), scale = run.scale_norm_to_cm;
  if (!side && drops.length && scale) {   // over hips about 32 cm wide
    const tilts = drops.map(d => degrees(Math.atan2(d * scale, 32))), usual = median(tilts);
    // The pelvis drops to one side and to the other in turn; what is always there is the tilt of the camera
    run.avg_pelvic_drop = averageOrNull(tilts.map(t => Math.abs(t - usual)));
  }

  if (world.size) measureWorld(run, frames, world, contacts, facing, heightCm);
  if (!side) for (const metric of ONLY_FROM_THE_SIDE) run[metric] = null;
}

/**
 * From the front or the rear legs and arms move along the depth, which one camera only guesses:
 * a knee bent by 40° in mid-stance came out straight in every video, in 3D too. And a foot that
 * goes along the depth rises and sinks in the picture while it is on the ground.
 */
const ONLY_FROM_THE_SIDE = [
  'stride_length_cm', 'step_length_cm', 'foot_strike_pattern', 'avg_ground_contact_ms', 'avg_flight_time_ms', 'duty_factor',
  'avg_landing_knee_angle', 'avg_landing_ankle_angle', 'avg_knee_angle_at_contact', 'avg_ankle_angle_at_contact', 'knee_flexion_range',
  'avg_thigh_separation', 'thigh_separation_range', 'avg_arm_swing',
  'symmetry_knee', 'symmetry_ankle', 'symmetry_hip', 'symmetry_step_length',
] as const;

/**
 * Frames in which each moment of the run counts as much as the others, though slow motion shows some in many more frames:
 * about as far apart for the runner as those at the speed of the run, or all of them where there are none.
 */
function evenly(frames: FrameMetrics[], slow: boolean[]): FrameMetrics[] {
  const gaps = slow.includes(true) ? frames.slice(1).flatMap((f, i) => slow[i] || slow[i + 1] ? [] : [f.timestamp_ms - frames[i].timestamp_ms]) : [];
  if (!gaps.length) return frames;
  const least = 0.75 * median(gaps), kept: FrameMetrics[] = [];
  for (const f of frames) if (!kept.length || f.timestamp_ms - kept.at(-1)!.timestamp_ms >= least) kept.push(f);
  return kept;
}

/** Shorter than for the feet: over 0.37 s, more than a step, the bounce of 12 cm came out as 7.6 at 30 fps. */
const BOUNCE_S = 0.18;

/** Over a fixed time (11 frames at 30 fps): a window fixed in frames would flatten the contacts at 10 fps. */
function smoothed(values: number[], fps: number, seconds = 11 / 30): number[] {
  let window = Math.min(11, round(fps * seconds));
  if (window % 2 === 0) window--;
  return window < 5 || values.length <= window ? values : savgol(values, window);
}

/** The time of a place between two frames: by theirs, as the time between them may change in a video. */
function timeAt(frames: FrameMetrics[], place: number): number {
  const before = Math.floor(place), a = frames[before].timestamp_ms;
  return a + (place - before) * ((frames[before + 1]?.timestamp_ms ?? a) - a);
}

/**
 * The contacts of both feet in the order of time, without two at once. By the middle of each, in ms: the lowest
 * frame may be anywhere in a long flat contact, and that of the next foot too, so that two seemed to be one.
 */
function stepsOf(frames: FrameMetrics[], peaks: Contacts['peaks'], ground: Ground, fps: number) {
  const minGap = (Math.max(Math.trunc(fps * 0.2), 2) - 0.5) * 1000 / fps;
  const strikes: { at: number; side: Side; moment: number }[] = [];
  const all = SIDES.flatMap(side => peaks[side].map(at => {
    const { left, right } = ground(side, at);
    // Of the times, not of the places: where frames are missing the middle one of them is up to 40 ms off
    return { at, side, moment: (timeAt(frames, left) + timeAt(frames, right)) / 2 };
  }));
  for (const p of all.sort((a, b) => a.moment - b.moment))
    if (!strikes.length || p.moment - strikes.at(-1)!.moment >= minGap) strikes.push(p);
  return strikes;
}

/** Whether the film is in slow motion anywhere between two places in a list of frames. */
const slowIn = (slow: boolean[], from: number, to: number) => slow.slice(Math.floor(from), Math.ceil(to) + 1).includes(true);

/** In strides: how far from a whole number of them two contacts of a foot may be, or from half a stride more two of both feet. */
const OFF_BEAT = 0.2;

/**
 * By the strides of each foot, as the contacts of one may be told later than those of the other: steps then seem to take 260 and
 * 380 ms in turn. Only the time in which the runner is seen, at the speed of the run, counts.
 */
function measureCadence(run: RunMetrics, frames: FrameMetrics[], strikes: ReturnType<typeof stepsOf>, slow: boolean[]) {
  const times = frames.map(f => f.timestamp_ms);
  const together = (a: number, b: number) => unbroken(times, a, b) && !slowIn(slow, a, b);
  const parts: number[][] = [], strides: number[] = [], steps: number[] = [];
  for (const s of SIDES) strikes.filter(k => k.side === s).forEach(({ at, moment }, i, all) => {
    if (i && together(all[i - 1].at, at)) { parts.at(-1)!.push(moment); strides.push(moment - all[i - 1].moment); } else parts.push([moment]);
  });
  strikes.forEach(({ at, side, moment }, i) => {
    if (i && strikes[i - 1].side !== side && together(strikes[i - 1].at, at)) steps.push(moment - strikes[i - 1].moment);
  });
  // Contacts may be missing between two that were found: the usual stride is the one that explains the most of them
  const whole = (n: number) => Math.max(1, round(n)), near = (n: number) => Math.max(0, 1 - ((n - whole(n)) / OFF_BEAT) ** 2);
  const explains = (ms: number) => [...strides.map(s => near(s / ms)), ...steps.map(s => near(s / ms + 0.5))].reduce((a, b) => a + b, 0);
  const usual = [...strides, ...steps.map(s => 2 * s)].filter(ms => ms > 120_000 / POSSIBLE_CADENCE[1])
    .reduce((best, ms) => { const fits = explains(ms); return fits > best.fits ? { ms, fits } : best; }, { ms: 0, fits: 0 }).ms;
  // A contact that is told too late makes one stride too long and the next one too short. So of the strides between any two contacts the
  // middle one is taken, and those over more of them count for more
  const passes = times.filter((t, i) => i && t - times[i - 1] > PAUSE_MS);   // where the runner comes into the picture again
  const found = parts.flatMap(part => {
    const place = [0];
    for (let i = 1; i < part.length; i++) place.push(place[i - 1] + whole((part[i] - part[i - 1]) / usual));
    const pass = passes.filter(t => t <= part[0]).length;
    return part.flatMap((a, i) => part.slice(i + 1, i + 25).map((b, k) => {
      const count = place[i + 1 + k] - place[i];
      return { count, ms: (b - a) / count, pass, one: k === 0 ? count : 0 };
    }));
  }).filter(f => Math.abs(f.ms / usual - 1) < OFF_BEAT).sort((a, b) => a.ms - b.ms);
  // Nothing tells whether a single stride is right: of pieces of films with three contacts 6 in 100 were off by more than 10%, with four none
  if (strides.length < 2 || !found.length) return;
  // For each time the runner comes by, by the strides in it: of a fast and a slow one the middle one was the one or the other, and one
  // contact more or less changed 166 to 185
  let sum = 0, count = 0;
  for (let pass = 0; pass <= passes.length; pass++) {
    const of = found.filter(f => f.pass === pass), strides = of.reduce((n, f) => n + f.one, 0);
    if (!strides) continue;
    let half = of.reduce((n, f) => n + f.count, 0) / 2;
    sum += strides * of.find(f => (half -= f.count) <= 0)!.ms;
    count += strides;
  }
  if (count) run.cadence_spm = round(120_000 * count / sum, 1);
}

/** From where to where a foot is on the ground, about a peak of its smoothed way: between the places of the frames. */
type Ground = (side: Side, peak: number) => { left: number; right: number };

/** The lowest frame about a peak of the smoothed way of a foot. */
function lowestAt(raw: number[], peak: number): number {
  let lowest = peak;
  for (let i = Math.max(0, peak - 3); i <= Math.min(raw.length - 1, peak + 3); i++) if (raw[i] > raw[lowest]) lowest = i;
  return lowest;
}

/** The same by the height alone, where nothing else tells: while it is within a tenth of its lift of its lowest. */
function lowOf(raw: number[], smooth: number[], peak: number): ReturnType<Ground> {
  const last = raw.length - 1, top = lowestAt(raw, peak), level = raw[top] - prominenceOf(smooth, peak).prominence * 0.1;
  let a = top, b = top;
  while (a > 0 && raw[a - 1] >= level) a--;
  while (b < last && raw[b + 1] >= level) b++;
  return {
    left: a - (a === 0 ? 0 : (raw[a] - level) / (raw[a] - raw[a - 1])),
    right: b + (b === last ? 0 : (raw[b] - level) / (raw[b] - raw[b + 1])),
  };
}

/** Weaker peaks of the way of a foot are mostly the edges of the clip. In heights of the picture. */
const CLEAR = 0.05;

/** In ms: what a joint did in a longer time in which it is not seen is a guess. One frame of 24 a second may be missing. */
const UNSEEN_MS = 90;

/** The nearest frames that show a metric, one up to a frame and one after it. Null where they are too far apart, and at the ends of the film. */
function knownAbout(frames: FrameMetrics[], fps: number, frame: number, field: FrameField): [before: number, after: number] | null {
  let a = frame, b = frame + 1;
  while (a >= 0 && frames[a][field] === null) a--;
  while (b < frames.length && frames[b][field] === null) b++;
  return a >= 0 && b < frames.length && frames[b].timestamp_ms - frames[a].timestamp_ms <= Math.max(UNSEEN_MS, 1100 / fps) ? [a, b] : null;
}

/** Whether both this frame and the next one show a metric: at a landing it changes too fast to do without one of them. */
const seenAt = (frames: FrameMetrics[], fps: number, frame: number, field: FrameField) => {
  const about = knownAbout(frames, fps, frame, field);
  return !!about && about[0] === frame && about[1] === frame + 1;
};

/**
 * The middle of a stance, as in the studies elite runners were measured in (Hanley et al. 2020 and 2023): when the middle of
 * the foot passes under the centre of mass, here the middle of the hips. Null where that is not seen. The foot is at its lowest
 * anywhere in a contact: read there, the ankle differed by 12° from step to step, and by up to 24° from the other leg.
 */
function stanceOf(frames: FrameMetrics[], fps: number, facing: number[], side: Side, { left, right }: { left: number; right: number }): number | null {
  const middle = (left + right) / 2, passes: number[] = [];
  const ahead = (i: number) => facing[i] * (frames[i][`${side}_foot_x`]! - frames[i].hip_x!);
  // A frame more at both ends, as the edges are not surer than that
  for (let i = Math.max(0, Math.floor(left) - 1); i <= Math.min(Math.ceil(right), frames.length - 2); i++) {
    const about = knownAbout(frames, fps, i, `${side}_foot_x`);
    if (about?.[0] !== i || about.some(k => frames[k].hip_x === null)) continue;
    const a = ahead(i), b = ahead(about[1]);
    if (a > 0 && b <= 0) passes.push(i + a / (a - b) * (about[1] - i));
  }
  return passes.length ? passes.reduce((a, b) => Math.abs(b - middle) < Math.abs(a - middle) ? b : a) : null;
}

/**
 * A metric at a place between two frames, on the curve through the nearest two on each side that show it. At 24 frames per
 * second a line between two of them cut 2° off the bend of the knee, the curve 1°.
 */
function valueAt(frames: FrameMetrics[], fps: number, place: number, field: FrameField): number | null {
  const about = knownAbout(frames, fps, Math.floor(place), field);
  if (!about) return null;
  const [a, b] = about, at = timeAt(frames, place), time = (i: number) => frames[i].timestamp_ms;
  // The outer two at least half the gap away: right beside the inner ones they only show their noise, up to 5 times as strong
  let c = a - 1, d = b;
  while (c > 0 && time(a) - time(c) < (time(b) - time(a)) / 2.1) c--;
  while (d + 1 < frames.length - 1 && time(d + 1) - time(b) < (time(b) - time(a)) / 2.1) d++;
  const nodes = [knownAbout(frames, fps, c, field)?.[0], a, b, knownAbout(frames, fps, d, field)?.[1]].filter(present);
  return nodes.reduce((sum, i) => sum + frames[i][field]! * nodes.reduce((share, j) => j === i ? share : share * (at - time(j)) / (time(i) - time(j)), 1), 0);
}

/** The frames nearest to the landing and the toe-off of each contact. */
function landingEvents(peaks: Contacts['peaks'], ground: Ground) {
  const events: [number, LandingTag][] = [];
  for (const [s, land, off] of [['left', 'L', 'TL'], ['right', 'R', 'TR']] as const) {
    for (const peak of peaks[s]) {
      const { left, right } = ground(s, peak);
      events.push([Math.round(left), land], [Math.round(right), off]);
    }
  }
  return events.sort((a, b) => a[0] - b[0]);
}

/**
 * Without the contacts whose landing or toe-off is not seen: a foot already down in the first frame landed
 * at some time nobody knows.
 */
function wholeContacts(frames: FrameMetrics[], fps: number, foot: Record<Side, number[]>, peaks: Contacts['peaks'], ground: Ground): Contacts['peaks'] {
  const depth = (side: Side, p: number) => prominenceOf(foot[side], p).prominence;
  const whole = (side: Side) => peaks[side].filter((p, _, all) => {
    // One that is cut off on the way down, or noise far away, is much weaker than the usual
    if (depth(side, p) < 0.4 * median(all.map(q => depth(side, q)))) return false;
    const { left, right } = ground(side, p), field = `${side}_foot_y` as const;
    return knownAbout(frames, fps, Math.ceil(left) - 1, field) && knownAbout(frames, fps, Math.floor(right), field);
  });
  return { left: whole('left'), right: whole('right') };
}

/**
 * The leg nearer to the camera, as the other one goes behind it in every contact: from contact to contact the foot ahead differed by
 * 3 cm there and by 6 on the other one, the shin by 3 and 5°. Unless it is out of the picture in more than half of them.
 */
function betterSeen(peaks: Contacts['peaks'], stances: Contacts['stances'], facing: number[]): Side {
  // Who goes right shows the right side. Where nothing tells the way no stance is known either
  const way = facing.reduce((a, b) => a + b, 0), near = way > 0 ? 'right' : 'left';
  const count = (s: Side) => (way ? stances[s].filter(present) : peaks[s]).length;
  return 2 * count(near) >= count(OTHER[near]) ? near : OTHER[near];
}

/** In ms: sprinters are on the ground for 80 at least. What is shorter is a skeleton that jumps. */
const SHORTEST_MS = 70;
const lasts = (frames: FrameMetrics[], { left, right }: ReturnType<Ground>) => timeAt(frames, right) - timeAt(frames, left) > SHORTEST_MS;

/** Contact and flight times, and the body at landing. Returns overstride in image widths. */
function measureContacts(
  run: RunMetrics, frames: FrameMetrics[], y: number[], contacts: Contacts, slow: boolean[], ground: Ground,
): number | null {
  const { side, peaks, stances } = contacts, main = peaks[side], fps = run.effective_fps;
  if (!main.length) return null;
  const edges = main.map(p => ground(side, p));
  contacts.landings = edges.map(e => Math.max(0, Math.min(round(e.left), frames.length - 1)));
  /** Whether a foot is seen in the two frames before and the two after a moment: beside a gap its speed is not known, and it seems to land elsewhere. */
  const seen = (s: Side, before: number) => [-1, 0, 1].every(i => seenAt(frames, fps, before + i, `heel_toe_diff_${s}`));
  /** Of the contacts at the speed of the run. */
  const msOf = (s: Side) => peaks[s].map(p => ground(s, p))
    .filter(e => !slowIn(slow, e.left, e.right) && seen(s, Math.ceil(e.left) - 1) && seen(s, Math.floor(e.right)))
    .map(e => timeAt(frames, e.right) - timeAt(frames, e.left)).filter(ms => ms > SHORTEST_MS);
  // Of a few the middle one is anything at all, and both legs are measured as well as one
  const own = msOf(side), contactMs = own.length < 4 ? SIDES.flatMap(msOf) : own;
  if (contactMs.length > 2) run.avg_ground_contact_ms = round(median(contactMs), 1);
  if (run.cadence_spm && run.avg_ground_contact_ms) {
    // By the cadence, so that the times shown add up to it
    const step = 60_000 / run.cadence_spm;
    if (step > run.avg_ground_contact_ms) run.avg_flight_time_ms = round(step - run.avg_ground_contact_ms, 1);
    run.duty_factor = round(run.avg_ground_contact_ms / step / 2, 3);
  }

  // Between two frames: the knee bends by up to 10° from one to the next there
  const clear = main.flatMap((p, i) => prominenceOf(y, p).prominence < CLEAR || !lasts(frames, edges[i]) || !seen(side, Math.ceil(edges[i].left) - 1) ? [] : [{ landing: edges[i].left, stance: stances[side][i] }]);
  const atLanding = (field: 'knee_angle' | 'ankle_angle' | 'tibia_angle' | 'overstride') =>
    clear.filter(c => seenAt(frames, fps, Math.floor(c.landing), `${field}_${side}`)).map(c => valueAt(frames, fps, c.landing, `${field}_${side}`)).filter(present);

  const overstrides = atLanding('overstride');
  run.avg_landing_knee_angle = averageOrNull(atLanding('knee_angle'));
  run.avg_landing_ankle_angle = averageOrNull(atLanding('ankle_angle'));
  run.avg_tibia_angle = averageOrNull(atLanding('tibia_angle'));
  run.knee_flexion_range = averageOrNull(clear.flatMap(({ landing, stance }) => {
    const a = valueAt(frames, fps, landing, `knee_angle_${side}`), b = stance === null ? null : valueAt(frames, fps, stance, `knee_angle_${side}`);
    return a === null || b === null ? [] : [Math.abs(b - a)];
  }));
  return overstrides.length ? mean(overstrides) : null;
}

/**
 * In ms from the landing. A foot turns by 10 to 20° in its last 40 ms in the air, and a landing is told to about 10 ms, so it is read a little
 * before. A quarter of the contact later, and at least 50 ms, a foot is as flat as it gets, and in the middle of the stance the heel of a fast
 * runner is already up. Always 50 ms after the landing a made-up runner with contacts of 276 ms, whose toes were down after 70 to 80 ms, was told to land on the
 * whole foot. In the films nearly all contacts are of 160 to 240 ms, so slower runners who land on the heel were tried only as made-up ones.
 */
const BEFORE_MS = 20, FLAT_MS = 50, FLAT = 0.25;
/** Of a run with a single landing in sight nothing is told, and the other leg counts too where the main one has less than three. */
const FEW_LANDINGS = 3;
/**
 * How far the toes go down against the heel between the two, in heights of the picture: about 5 and 8 cm. Who lands on the heel puts
 * the toes down afterwards, who lands on the forefoot has them down already. Set on 166 landings of 30 runners, read by eye. With thresholds
 * from the other runners 7 of 10 landings and films came out as the eye had them, nearly all others as the neighbour. Those are chosen moments, though:
 * with these, too, chosen from the others it was 5 of 10 landings and films. The angle at the landing and the shin gave 5 of 10 landings and films, the shin alone nothing.
 */
const FOREFOOT = 0.022, HEEL = 0.036;
export const strikeOf = (turn: number) => turn > HEEL ? 'Heel strike ⚠️' : turn < FOREFOOT ? 'Forefoot / Midfoot 🌿' : 'Midfoot';

/** Which part of the foot lands first: of the main leg, as the other one is partly hidden, unless one leg lands on the heel and the other on the forefoot. */
function strikePattern(frames: FrameMetrics[], seen: Landmarks[], { side, peaks, stances }: Contacts, ground: Ground): string | null {
  const times = frames.map(f => f.timestamp_ms);
  const turnsOf = (s: Side) => {
    const { heel, toe, smallToe } = JOINTS[s];
    // Of both toes, as many land on the outer edge of the foot
    const toesUp = seen.map(({ at, score, cut }) => [heel, toe, smallToe].every(k => score[k] > 0.4 && !cut(k)) ? at(heel).y - (at(toe).y + at(smallToe).y) / 2 : null);
    // With frames further apart nearly every foot seems to turn as little as on the forefoot: with every second frame 19 of 34 heels and whole feet did
    const upAt = (ms: number) => {
      const b = times.findIndex(t => t > ms), a = b - 1, before = toesUp[a], after = toesUp[b];
      return present(before) && present(after) && times[b] - times[a] <= CLOSE_MS ? before + (ms - times[a]) / (times[b] - times[a]) * (after - before) : null;
    };
    return peaks[s].flatMap((peak, i) => {
      const { left, right } = ground(s, peak), landing = timeAt(frames, left);
      const air = upAt(landing - BEFORE_MS), flat = upAt(landing + Math.max(FLAT_MS, FLAT * (timeAt(frames, right) - landing)));
      return stances[s][i] === null || air === null || flat === null ? [] : [air - flat];
    });
  };
  const partOf = (turns: number[]) => turns.length > 1 ? strikeOf(median(turns)) : null;
  const main = turnsOf(side), rest = turnsOf(OTHER[side]);
  const part = partOf(main.length < FEW_LANDINGS ? [...main, ...rest] : main), other = partOf(rest);
  return part && other && part !== other && part !== 'Midfoot' && other !== 'Midfoot' ? 'Mixed' : part;
}

function measureBraking(run: RunMetrics, frames: FrameMetrics[], seen: Landmarks[], facing: number[], { peaks, stances }: Contacts, ground: Ground) {
  // In the picture of the steadied runner, whose middle goes evenly with them
  const ahead = (...points: number[]) => seen.map(({ at, score }, i) => points.every(k => score[k] > 0.4) ? facing[i] * (mean(points.map(k => at(k).x)) - 0.5) : null);
  const stands = SIDES.flatMap(side => peaks[side].flatMap((peak, i) => {
    const under = stances[side][i], { left, right } = ground(side, peak);
    return under === null ? [] : [{ side, lands: timeAt(frames, left), under: timeAt(frames, under), leaves: timeAt(frames, right) }];
  })).sort((a, b) => a.under - b.under);
  const found = brakingOf(frames.map(f => f.timestamp_ms), ahead(11, 12), { left: ahead(JOINTS.left.toe), right: ahead(JOINTS.right.toe) }, stands);
  if (found) [run.pelvis_braking, run.pelvis_braking_error] = [round(found.percent, 1), round(found.error, 1)];
}

/** The angle of a joint in the middle of each stance of a leg. */
const inStance = (frames: FrameMetrics[], fps: number, { stances }: Contacts, side: Side, joint: 'knee' | 'ankle' | 'hip') =>
  stances[side].filter(present).map(at => valueAt(frames, fps, at, `${joint}_angle_${side}`)).filter(present);

function measureMidStance(run: RunMetrics, frames: FrameMetrics[], y: number[], contacts: Contacts, sideView: boolean) {
  const { side, peaks } = contacts;
  run.avg_knee_angle_at_contact = averageOrNull(inStance(frames, run.effective_fps, contacts, side, 'knee'));
  run.avg_ankle_angle_at_contact = averageOrNull(inStance(frames, run.effective_fps, contacts, side, 'ankle'));
  if (!sideView) return;

  const ranges = reaches(frames, side, peaks[side].filter(p => prominenceOf(y, p).prominence >= CLEAR));
  if (ranges.length && run.scale_x_norm_to_cm) {
    run.stride_length_cm = round(median(ranges) * run.scale_x_norm_to_cm, 1);
    run.step_length_cm = round(run.stride_length_cm / 2, 1);
  }
}

/** How far a foot travels relative to the hips from one contact to the next, in image widths. */
function reaches(frames: FrameMetrics[], side: Side, contacts: number[]): number[] {
  if (frames.every(f => f.hip_x === null)) return [];
  const foot = fillGaps(frames.map(f => f[`${side}_foot_x`] || null));
  const hip = fillGaps(frames.map(f => f.hip_x));
  const relative = foot.map((x, i) => x - hip[i]);
  const ranges: number[] = [], times = frames.map(f => f.timestamp_ms);
  for (let i = 0; i + 1 < contacts.length; i++) {
    if (!unbroken(times, contacts[i], contacts[i + 1])) continue;
    const stride = relative.slice(contacts[i], contacts[i + 1] + 1);
    if (stride.length > 2) ranges.push(Math.max(...stride) - Math.min(...stride));
  }
  return ranges;
}

/** Each leg in the middle of its own stances, left against right. */
function measureSymmetry(run: RunMetrics, frames: FrameMetrics[], contacts: Contacts, sideView: boolean) {
  const { peaks } = contacts;
  if (!peaks.left.length || !peaks.right.length) return;
  for (const joint of ['knee', 'ankle', 'hip'] as const) {
    const [left, right] = SIDES.map(s => inStance(frames, run.effective_fps, contacts, s, joint));
    // From one stance of each leg it was 4° or more off in a quarter of the pieces of real films, from two in one of eight
    if (left.length > 1 && right.length > 1) run[`symmetry_${joint}`] = round(Math.abs(median(left) - median(right)), 1);
  }
  if (!sideView) return;
  // By the reach, not by how far ahead the foot is in mid-stance: that is next to nothing to divide by
  const [left, right] = SIDES.map(s => reaches(frames, s, peaks[s]));
  if (!left.length || !right.length) return;
  const l = median(left), r = median(right), size = (Math.abs(l) + Math.abs(r)) / 2;
  if (size > 1e-4) run.symmetry_step_length = round(Math.abs(l - r) / size * 100, 1);
}

// ── With a 3D skeleton: metres instead of shares of the image ────────────────

function measureWorld(
  run: RunMetrics, frames: FrameMetrics[], world: Map<number, WorldFrame>,
  { side, peaks, landings }: Contacts, facing: number[], heightCm: number | null,
) {
  const placed = frames.map(f => world.get(f.frame_index)).map(w => w?.midHip ? { ...w, midHip: w.midHip } : null);
  const hips = placed.filter(present).map(w => w.midHip), times = frames.map(f => f.timestamp_ms);

  /** Range of a foot relative to the hips along a direction on the ground, for each stride. */
  const strideRanges = (s: Side, direction: (from: number, to: number) => [number, number] | null) => {
    const ranges: number[] = [];
    for (let i = 0; i + 1 < peaks[s].length; i++) {
      const from = peaks[s][i], to = peaks[s][i + 1];
      const way = direction(from, to);
      if (!way || !unbroken(times, from, to)) continue;
      const along = placed.slice(from, to + 1).flatMap(w => {
        const foot = w?.[`${s}Foot`];
        return w && foot ? [(foot.x - w.midHip.x) * way[0] + (foot.z - w.midHip.z) * way[1]] : [];
      });
      const range = Math.max(...along) - Math.min(...along);
      if (along.length > 2 && range > 0.3 && range < 3) ranges.push(range);
    }
    return ranges;
  };
  const wayOf = (a: Point3, b: Point3, least: number): [number, number] | null => {
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.sqrt(dx * dx + dz * dz);
    return length > least ? [dx / length, dz / length] : null;
  };

  const strides = strideRanges(side, (from, to) => {
    const a = placed[from], b = placed[to];
    return a && b ? wayOf(a.midHip, b.midHip, 0.01) : null;
  });
  // The depth is a guess, so in 3D the bounce is not measured at all (1 to 600 cm in real runs) and the reach is measured only where the picture does not show it
  if (strides.length && run.stride_length_cm === null) {
    run.stride_length_cm = round(median(strides) * 100, 1);
    run.step_length_cm = round(run.stride_length_cm / 2, 1);
  }

  // The image shows overstride directly; the 3D value only stands in when there is
  // no height to scale the image with. Along image X: the depth is a guess.
  if (run.camera_view === 'side' && run.avg_overstride_cm === null) {
    run.avg_overstride_cm = averageOrNull(landings.flatMap(i => {
      const w = placed[i], ankle = w?.[`${side}Ankle`];
      return w && ankle && facing[i] ? [(ankle.x - w.midHip.x) * facing[i]] : [];
    }).map(m => m * 100));
  }

  const way = (hips.length >= 2 && wayOf(hips[0], hips.at(-1)!, 0.05)) || [1, 0] as [number, number];
  const left = strideRanges('left', () => way), right = strideRanges('right', () => way);
  if (left.length && right.length && run.symmetry_step_length === null) {
    const l = median(left), r = median(right), size = (l + r) / 2;
    if (size > 0.01) run.symmetry_step_length = round(Math.abs(l - r) / size * 100, 1);
  }

  if (heightCm) run.leg_length_cm = round(heightCm * 0.47, 1);
  run.measurement_method = 'skeleton_3d';
}
