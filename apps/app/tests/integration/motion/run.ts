/** A runner made of numbers: a side view of a run with known steps. */
import { type PoseFrame, type WorldFrame } from '@isostride/core/motion';

export const CADENCE = 180;          // steps per minute, both feet
export const SIZE = { width: 1000, height: 1000 };
export const STRIDE_S = 2 * 60 / CADENCE;   // one full cycle of a leg
export const STANCE = 0.35;                 // share of the cycle the foot is on the ground
const LANDS_AHEAD = 0.05;            // ankle ahead of the hip at landing, image widths
const LEAVES_BEHIND = -0.12;

/** Ankle relative to the hip along the run, and its height in the image. */
function ankle(phase: number): [ahead: number, y: number] {
  if (phase < STANCE) {
    const u = phase / STANCE;
    return [LANDS_AHEAD + (LEAVES_BEHIND - LANDS_AHEAD) * u, 0.88 + 0.004 * Math.sin(Math.PI * u)];
  }
  const u = (phase - STANCE) / (1 - STANCE);
  return [LEAVES_BEHIND + (LANDS_AHEAD - LEAVES_BEHIND) * u, 0.88 - 0.16 * Math.sin(Math.PI * u)];
}

/** facing: 1 runs to the right, -1 to the left. step: keep every N-th frame. */
export function poses({ fps = 30, seconds = 5, step = 1, facing = 1, crossesFrame = false } = {}): PoseFrame[] {
  const frames: PoseFrame[] = [];
  const count = Math.trunc(fps * seconds);
  for (let index = 0; index < count; index += step) {
    const t = index / fps;
    const hip = 0.5 + (crossesFrame ? 0.7 * (index / (count - 1) - 0.5) : 0);
    const zeros = () => new Array<number>(23).fill(0);
    const frame = { index, timestampMs: t * 1000, x: zeros(), y: zeros(), z: zeros(), score: zeros().fill(1) };
    const put = (k: number, along: number, y: number) => {
      frame.x[k] = (facing > 0 ? along : 1 - along) * SIZE.width;
      frame.y[k] = y * SIZE.height;
    };
    put(0, hip + 0.02, 0.15);
    for (const [shoulder, hipId, knee, ankleId, heel, toe, smallToe, offset] of [[5, 11, 13, 15, 19, 17, 18, 0], [6, 12, 14, 16, 22, 20, 21, 0.5]]) {
      const [ahead, y] = ankle((t / STRIDE_S + offset) % 1);
      put(shoulder, hip + 0.01, 0.28);
      put(hipId, hip, 0.52);
      put(knee, hip + ahead / 2 + 0.02, (0.52 + y) / 2);
      put(ankleId, hip + ahead, y);
      put(heel, hip + ahead - 0.01, y + 0.015);
      put(toe, hip + ahead + 0.03, y + 0.015);
      put(smallToe, hip + ahead + 0.025, y + 0.015);
    }
    frames.push(frame);
  }
  return frames;
}

/** The same run as a 3D engine gives it; driftZ: hips' slow drift in depth, metres. */
export function world(run: PoseFrame[], driftZ = 0): WorldFrame[] {
  const metres = 2 / SIZE.width;
  return run.map((f, i) => {
    const point = (k: number) => ({ x: f.x[k] * metres, y: f.y[k] * metres, z: 3 + driftZ * i / run.length });
    return {
      index: f.index, midHip: point(11), landmarks: null,
      leftFoot: point(19), rightFoot: point(22), leftAnkle: point(15), rightAnkle: point(16),
    };
  });
}
