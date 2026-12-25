/** What is drawn over the video: in the player, in the exported video and in the picture of the whole run. */
import { type ChartsData, JOINT_NAMES, type JointName, type Row } from './charts';

export type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** Where the picture lies on the canvas, and how thick a line of one unit is. */
export interface Place { x: number; y: number; width: number; height: number; unit: number;
  /** Decimals with a comma, as Polish has them. */
  comma?: boolean;
}

export const LAYERS = ['skeleton', 'angles', 'trunk', 'ankleLean', 'projection3d'] as const;
export type Layer = typeof LAYERS[number];
export type Layers = Record<Layer, boolean>;

/** The left side is blue and the right side orange, here as in the charts. */
export const LEFT = '#5aa9ff', RIGHT = '#ff8f52', MIDDLE = '#f1f4fa';
const MODEL = '#d58bff', GOOD = '#4ade80', FAIR = '#f5a524', POOR = '#f87171';
const INK = 'rgba(12, 15, 22, .72)';
const FONT = '"Geist Variable", system-ui, sans-serif';

type Bone = [a: JointName, b: JointName, colour: string];
const BONES: Bone[] = [
  ['nose', 'lsh', MIDDLE], ['nose', 'rsh', MIDDLE],
  ['lsh', 'rsh', MIDDLE], ['lhp', 'rhp', MIDDLE], ['lsh', 'lhp', MIDDLE], ['rsh', 'rhp', MIDDLE],
  ...(['l', 'r'] as const).flatMap(s => ([['sh', 'el'], ['el', 'wr'], ['hp', 'kn'], ['kn', 'an'], ['an', 'hl'], ['an', 'ft'], ['hl', 'ft']] as const)
    .map(([a, b]): Bone => [`${s}${a}`, `${s}${b}`, s === 'l' ? LEFT : RIGHT])),
];

type Spot = [x: number, y: number];
type Spots = Partial<Record<JointName, Spot>>;

/** Whether a row still holds at a time. Where the runner is not seen there are no rows, and the last skeleton must not stay. */
export const stillShown = (row: Row, time: number, fps: number) => time - row.t < Math.max(0.25, 1.5 / fps);

export function drawOverlay(ctx: Context, row: Row, place: Place, layers: Layers, data: ChartsData, yaw = 0) {
  const spots: Spots = {};
  for (const name of JOINT_NAMES) {
    const joint = row[name];
    if (joint) spots[name] = [place.x + joint[0] * place.width, place.y + joint[1] * place.height];
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Turned, the scene is a drawing of its own: the video under it would not fit
  if (yaw && layers.projection3d) drawModel(ctx, row, spots, place, data, yaw);
  else {
    if (layers.projection3d) drawModel(ctx, row, spots, place, data, 0);
    if (layers.skeleton) drawSkeleton(ctx, spots, place.unit);
    const shoulders = middle(spots.lsh, spots.rsh);
    if (layers.trunk) drawLean(ctx, middle(spots.lhp, spots.rhp), shoulders, row.trk, 10, place);
    if (layers.ankleLean) drawLean(ctx, middle(spots.lan, spots.ran), shoulders, row.ankLean, 12, place);
    if (layers.angles) drawAngles(ctx, row, spots, place.unit);
  }
  ctx.restore();
}

export function drawSkeleton(ctx: Context, spots: Spots, unit: number) {
  const stroke = (width: number, colour?: string) => {
    ctx.lineWidth = width * unit;
    for (const [a, b, own] of BONES) {
      const from = spots[a], to = spots[b];
      if (!from || !to) continue;
      ctx.strokeStyle = colour ?? own;
      ctx.beginPath();
      ctx.moveTo(...from);
      ctx.lineTo(...to);
      ctx.stroke();
    }
  };
  stroke(5, 'rgba(12, 15, 22, .45)');   // so that it shows on any background
  stroke(2.6);
  for (const spot of Object.values(spots)) dot(ctx, spot, 3.4 * unit, '#fff', 'rgba(12, 15, 22, .8)', unit);
}

export function dot(ctx: Context, [x, y]: Spot, radius: number, fill: string, edge = '', width = 1) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
  if (!edge) return;
  ctx.strokeStyle = edge;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** A label on a dark plate; its left edge, or its middle, at x. */
export function label(ctx: Context, text: string, x: number, y: number, colour: string, unit: number, centred = false) {
  ctx.font = `600 ${12 * unit}px ${FONT}`;
  const width = ctx.measureText(text).width, pad = 5 * unit, height = 18 * unit;
  const left = centred ? x - width / 2 : x + pad;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(left - pad, y - height / 2, width + 2 * pad, height, 5 * unit);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left, y + unit * 0.5);
}

const ANGLES = [
  ['kL', 'lkn', LEFT], ['kR', 'rkn', RIGHT], ['hL', 'lhp', LEFT], ['hR', 'rhp', RIGHT],
  ['aL', 'lan', LEFT], ['aR', 'ran', RIGHT], ['armL', 'lel', LEFT], ['armR', 'rel', RIGHT],
] as const;

function drawAngles(ctx: Context, row: Row, spots: Spots, unit: number) {
  for (const [key, joint, colour] of ANGLES) {
    const spot = spots[joint], value = row[key];
    if (spot && value !== null) label(ctx, `${Math.round(value)}°`, spot[0] + 7 * unit, spot[1] - 6 * unit, colour, unit);
  }
}

/** A needle from the hips or the ankles, turned from the vertical as far as the body is. */
function drawLean(ctx: Context, at: Spot | null, shoulders: Spot | null, lean: number | null, most: number, { unit, comma }: Place) {
  if (!at || !shoulders || lean === null) return;
  // Above 0 is ahead on the way of the run, which may go to either side of the picture
  const [x, y] = at, length = 34 * unit, angle = Math.sign(shoulders[0] - x) * Math.abs(lean) * Math.PI / 180;
  const colour = Math.abs(lean) < 5 ? GOOD : Math.abs(lean) < most ? FAIR : POOR;
  ctx.lineWidth = 2 * unit;
  ctx.strokeStyle = 'rgba(255, 255, 255, .35)';
  ctx.beginPath();
  ctx.arc(x, y, length, Math.PI, 2 * Math.PI);
  ctx.stroke();
  ctx.lineWidth = 3 * unit;
  ctx.strokeStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + length * Math.sin(angle), y - length * Math.cos(angle));
  ctx.stroke();
  dot(ctx, at, 3.5 * unit, colour);
  label(ctx, `${lean.toFixed(1).replace('.', comma ? ',' : '.')}°`, x, y - length - 12 * unit, colour, unit, true);
}

const middle = (a?: Spot, b?: Spot): Spot | null => a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : null;

// ── The 3D skeleton ──────────────────────────────────────────────────────────

type Space = [x: number, y: number, z: number];

/** Degrees around the vertical through the hips. */
function drawModel(ctx: Context, row: Row, spots: Spots, place: Place, data: ChartsData, yaw: number) {
  let points: Partial<Record<JointName, Space>> = {};
  for (const name of JOINT_NAMES) {
    const joint = row[name];
    if (joint?.length === 6) points[name] = [joint[3], joint[4], joint[5]];
  }
  if (yaw) points = turned(points, yaw);
  const shown = (!yaw && inCamera(points, spots, place, data)) || flat(points, spots);
  if (!shown) return;

  const { unit } = place;
  if (yaw) {
    ctx.fillStyle = '#14171d';
    ctx.fillRect(place.x, place.y, place.width, place.height);
    drawGround(ctx, shown, place);
    drawSkeleton(ctx, shown, unit);
    label(ctx, `${Math.round(yaw)}°`, place.x + 14 * unit, place.y + 20 * unit, MODEL, unit);
    return;
  }
  ctx.lineWidth = 2.6 * unit;
  ctx.strokeStyle = MODEL;
  ctx.setLineDash([6 * unit, 5 * unit]);
  for (const [a, b] of BONES) {
    const from = shown[a], to = shown[b];
    if (!from || !to) continue;
    ctx.beginPath();
    ctx.moveTo(...from);
    ctx.lineTo(...to);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const spot of Object.values(shown)) dot(ctx, spot, 3 * unit, MODEL);
}

function turned(points: Partial<Record<JointName, Space>>, yaw: number): typeof points {
  const { lhp, rhp } = points;
  if (!lhp || !rhp) return points;
  const x = (lhp[0] + rhp[0]) / 2, z = (lhp[2] + rhp[2]) / 2;
  // Depth from one camera comes out too shallow; stretched, the turned body keeps its proportions
  const range = (k: number) => {
    const all = Object.values(points).map(p => p[k]);
    return Math.max(...all) - Math.min(...all);
  };
  const wide = range(0), deep = range(2);
  const stretch = deep > 0.01 && wide > 0.01 ? Math.max(1, wide / deep * 0.7) : 1;
  const cos = Math.cos(yaw * Math.PI / 180), sin = Math.sin(yaw * Math.PI / 180);
  return Object.fromEntries(Object.entries(points).map(([name, p]) => {
    const dx = p[0] - x, dz = (p[2] - z) * stretch;
    return [name, [x + dx * cos + dz * sin, p[1], z + (dz * cos - dx * sin) / stretch]];
  }));
}

/** Through the lens, the hips laid on those in the picture. Only for a skeleton placed in front of the camera. */
function inCamera(points: Partial<Record<JointName, Space>>, spots: Spots, place: Place, data: ChartsData): Spots | null {
  const depths = Object.values(points).map(p => p[2]).sort((a, b) => a - b);
  if (!depths.length || depths[depths.length >> 1] <= 1) return null;
  const focal = data.focalPx ?? Math.max(data.imgW, data.imgH) * 1.2;
  const seen: Spots = {};
  for (const [name, [x, y, z]] of Object.entries(points) as [JointName, Space][]) if (z > 0.1) seen[name] = [
    place.x + (focal * x / z + data.imgW / 2) / data.imgW * place.width,
    place.y + (focal * y / z + data.imgH / 2) / data.imgH * place.height,
  ];
  const from = middle(seen.lhp, seen.rhp), to = middle(spots.lhp, spots.rhp);
  if (from && to) for (const spot of Object.values(seen)) { spot[0] += to[0] - from[0]; spot[1] += to[1] - from[1]; }
  return seen;
}

/** Without perspective, as large as the trunk in the picture. */
function flat(points: Partial<Record<JointName, Space>>, spots: Spots): Spots | null {
  const hips = middle(spots.lhp, spots.rhp), shoulders = middle(spots.lsh, spots.rsh);
  const { lhp, rhp, lsh, rsh } = points;
  if (!hips || !shoulders || !lhp || !rhp || !lsh || !rsh) return null;
  const x = (lhp[0] + rhp[0]) / 2, y = (lhp[1] + rhp[1]) / 2;
  const trunk = Math.hypot((lsh[0] + rsh[0]) / 2 - x, (lsh[1] + rsh[1]) / 2 - y);
  if (trunk < 0.001) return null;
  const scale = Math.hypot(shoulders[0] - hips[0], shoulders[1] - hips[1]) / trunk;
  return Object.fromEntries(Object.entries(points).map(([name, p]) =>
    [name, [hips[0] + scale * (p[0] - x), hips[1] + scale * (p[1] - y)]]));
}

function drawGround(ctx: Context, spots: Spots, { x, y, width, height, unit }: Place) {
  const feet = Object.entries(spots).filter(([name]) => /^.(an|hl|ft)$/.test(name)).map(([, s]) => s[1]);
  const ground = Math.max(...feet, y + height * 0.6) + 2 * unit, bottom = y + height;
  const centre = middle(spots.lhp, spots.rhp)?.[0] ?? x + width / 2;
  if (ground >= bottom) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, ground, width, bottom - ground);
  ctx.clip();
  ctx.strokeStyle = 'rgba(154, 165, 255, .22)';
  ctx.lineWidth = unit;
  ctx.beginPath();
  for (let i = 0; i <= 10; i++) {
    const at = ground + (bottom - ground) * (i / 10) ** 2;
    ctx.moveTo(x, at);
    ctx.lineTo(x + width, at);
  }
  for (let i = -10; i <= 10; i++) {
    ctx.moveTo(centre + i * width * 0.03, ground);
    ctx.lineTo(centre + i * width * 0.2, bottom);
  }
  ctx.stroke();
  ctx.restore();
}

/** The colours of a distance measured over the video, the same in both themes as the video is. */
export const MEASURE = { line: '#fff', parts: '#cfd6e4', joint: '#4f5fe6' };
