/** A runner of known height whose every measure is known, seen from the side. Lengths in centimetres. */
import { type PoseFrame } from '@isostride/core/motion';

/** Noise that is the same each time. */
export function noise(seed: number) {
  let s = seed >>> 0;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  return () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
}

export const PICTURE = { width: 1920, height: 1080 };
const HEIGHT = 178, PIXELS = 3.5;   // for a centimetre

export interface Known {
  fps?: number; seconds?: number; spm?: number;
  /** Share of the stride that a foot is on the ground. */
  stance?: number;
  /** Of the ankle from the hip, at landing and at toe-off. */
  ahead?: number; behind?: number;
  /** How far the hips go up and down, and the foot sinks in the middle of the contact. */
  bounce?: number; dip?: number;
  /** How high a foot is lifted in the air. */
  lift?: number;
  lean?: number; facing?: 1 | -1;
  /** Of the hips, in widths of the picture, at the start and at the end. */
  from?: number; to?: number;
  /** By how much the lowest speed of the hips, 0.4 into each contact, is under the mean one, as a share of that. */
  loss?: number;
  /** Pixels of noise. */
  shaken?: number; seed?: number;
  /** Of the upper arm from the trunk, in degrees, forward above 0; by the phase of the stride. */
  arm?: (phase: number) => number;
}

export function runner({
  fps = 60, seconds = 6, spm = 175, stance = 0.32, ahead = 15, behind = -45, bounce = 0, dip = 0, lift = 45, lean = 7, facing = 1,
  from = 0.5, to = 0.5, loss = 0, shaken = 0, seed = 1, arm = () => 20,
}: Known = {}): PoseFrame[] {
  const by = noise(seed), stride = 120 / spm, leg = 0.49 * HEIGHT, trunk = 0.29 * HEIGHT, L = lean * Math.PI / 180;
  /** In the air the foot goes on back at first, and before it lands it goes back again, at 0.8 of the speed of the run: as in films of runners. */
  const swing = (u: number) => {
    const back = (behind - ahead) / stance * (1 - stance);   // the way at the speed of the run in this time
    return behind + (ahead - behind) * u * u * (3 - 2 * u) + back * u * (1 - u) ** 2 - 0.8 * back * u * u * (1 - u);
  };
  /** How far the hips are ahead of a point that goes evenly: the foot on the ground slows them down for 0.4 of its contact, then speeds them up again. */
  const sway = (step: number) => {
    const contact = 2 * stance, least = 0.4 * contact, u = Math.min(step, contact), part = u < least ? least : contact - least;
    const lost = u / 2 + (u < least ? -1 : 1) * part / (2 * Math.PI) * Math.sin(Math.PI * (u < least ? u : u - least) / part);
    return loss / (1 - contact / 2) * (ahead - behind) / contact * (contact / 2 * step - lost);
  };
  return Array.from({ length: Math.round(fps * seconds) }, (_, index) => {
    const t = index / fps, cycle = t / stride, zeros = () => new Array<number>(23).fill(0);
    const frame: PoseFrame = { index, timestampMs: t * 1000, x: zeros(), y: zeros(), z: zeros(), score: zeros().fill(0.9) };
    const hipX = (from + (to - from) * t / seconds) * PICTURE.width, ground = PICTURE.height * 0.9;
    const up = leg * 0.95 + bounce / 2 * Math.cos(2 * Math.PI * (2 * cycle - stance));   // lowest in the middle of a contact
    const put = (k: number, along: number, y: number) => {
      frame.x[k] = hipX + facing * along * PIXELS + shaken * by();
      frame.y[k] = ground - y * PIXELS + shaken * by();
    };
    const hips = sway(2 * cycle % 1), shoulderX = hips + trunk * Math.sin(L), shoulderY = up + trunk * Math.cos(L);
    put(0, shoulderX + 8, 0.925 * HEIGHT - leg * 0.05 + (up - leg * 0.95));
    for (const [offset, shoulder, elbow, wrist, hip, knee, ankle, heel, toe, smallToe] of [[0, 5, 7, 9, 11, 13, 15, 19, 17, 18], [0.5, 6, 8, 10, 12, 14, 16, 22, 20, 21]]) {
      const phase = (cycle + offset) % 1;
      let along: number, y: number;
      if (phase < stance) { along = ahead + (behind - ahead) * phase / stance; y = -dip * Math.sin(Math.PI * phase / stance); }
      else { const u = (phase - stance) / (1 - stance); along = swing(u); y = lift * Math.sin(Math.PI * u); }
      const high = y + 8, reach = along - hips, away = Math.hypot(reach, up - high), half = leg * 0.96 / 2, bend = Math.sqrt(Math.max(0, half * half - away * away / 4));
      const upper = arm(phase) * Math.PI / 180 - L;
      put(shoulder, shoulderX, shoulderY);
      put(elbow, shoulderX + 33 * Math.sin(upper), shoulderY - 33 * Math.cos(upper));
      put(wrist, shoulderX + 33 * Math.sin(upper) + 25, shoulderY - 33 * Math.cos(upper));
      put(hip, hips, up);
      put(knee, hips + reach / 2 + bend * (up - high) / away, (up + high) / 2 + bend * reach / away);
      put(ankle, along, high);
      put(heel, along - 5, y + 1);
      put(toe, along + 15, y + 1);
      frame.x[smallToe] = frame.x[toe]; frame.y[smallToe] = frame.y[toe];
    }
    return frame;
  });
}

/**
 * Who lands with the toes so many cm higher against the heel than on a flat foot. They come up in the last 90 ms in the air and are down
 * so many ms after it lands, 40 as in films. The network shows them up before every landing: by about 2 to 4 cm on the forefoot, 6 on the whole
 * foot, 10 on the heel. The thresholds of the app lie between these, so what is told of them says nothing of how often it is right in films.
 */
export const landing = (run: Known, toesUp: (side: 'left' | 'right') => number, down = 40) => runner(run).map(f => {
  const y = [...f.y], stride = 120_000 / (run.spm ?? 175);
  for (const [offset, side, ...toes] of [[0, 'left', 17, 18], [0.5, 'right', 20, 21]] as const) {
    const since = (f.timestampMs / stride + offset) % 1 * stride;
    const share = since < down ? 1 - since / down : Math.max(0, 1 - (stride - since) / 90);
    // Up in full from 40 ms before
    for (const k of toes) y[k] -= Math.min(1, since < down ? share : share * 1.8) * toesUp(side) * 3.5;
  }
  return { ...f, y };
});
