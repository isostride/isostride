/** What is drawn over the video: in the player, in the exported video and in the picture of the whole run. */
import { JOINT_NAMES, type JointName, type Row } from './charts';

export type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** Where the picture lies on the canvas, and how thick a line of one unit is. */
export interface Place { x: number; y: number; width: number; height: number; unit: number;
  /** Decimals with a comma, as Polish has them. */
  comma?: boolean;
}

export const LAYERS = ['skeleton', 'angles', 'trunk', 'ankleLean'] as const;
export type Layer = typeof LAYERS[number];
export type Layers = Record<Layer, boolean>;

/** The left side is blue and the right side orange, here as in the charts. */
export const LEFT = '#5aa9ff', RIGHT = '#ff8f52', MIDDLE = '#f1f4fa';
const GOOD = '#4ade80', FAIR = '#f5a524', POOR = '#f87171';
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

export function drawOverlay(ctx: Context, row: Row, place: Place, layers: Layers) {
  const spots: Spots = {};
  for (const name of JOINT_NAMES) {
    const joint = row[name];
    if (joint) spots[name] = [place.x + joint[0] * place.width, place.y + joint[1] * place.height];
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (layers.skeleton) drawSkeleton(ctx, spots, place.unit);
  const shoulders = middle(spots.lsh, spots.rsh);
  if (layers.trunk) drawLean(ctx, middle(spots.lhp, spots.rhp), shoulders, row.trk, 10, place);
  if (layers.ankleLean) drawLean(ctx, middle(spots.lan, spots.ran), shoulders, row.ankLean, 12, place);
  if (layers.angles) drawAngles(ctx, row, spots, place.unit);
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

/** The colours of a distance measured over the video, the same in both themes as the video is. */
export const MEASURE = { line: '#fff', parts: '#cfd6e4', joint: '#4f5fe6' };
