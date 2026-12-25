/** Turns a frame into the inputs of the networks, the way rtmlib does with OpenCV. */
import type { Box } from '@isostride/core/motion';

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;   // RGBA
}

/** The part of the frame the pose network looks at, in frame pixels. */
export interface Crop { cx: number; cy: number; width: number; height: number }

export const DETECT_SIZE = 640;
export const POSE_WIDTH = 288;
export const POSE_HEIGHT = 384;

// Of red, green and blue: the pose network takes RGB, the detector BGR
const MEAN = [123.675, 116.28, 103.53];
const STD = [58.395, 57.12, 57.375];
const BGR = [2, 1, 0];

/** Whole frame scaled into a 640x640 square, grey below or beside it (YOLOX). */
export function detectorInput(img: Pixels): { input: Float32Array; ratio: number } {
  const S = DETECT_SIZE;
  const ratio = Math.min(S / img.height, S / img.width);
  const w = Math.trunc(img.width * ratio), h = Math.trunc(img.height * ratio);
  const input = new Float32Array(3 * S * S).fill(114);
  const { data, width } = img;
  const fx = img.width / w, fy = img.height / h;

  for (let y = 0; y < h; y++) {
    const sy = Math.min(Math.max((y + 0.5) * fy - 0.5, 0), img.height - 1);
    const y0 = Math.floor(sy), y1 = Math.min(y0 + 1, img.height - 1), wy = sy - y0;
    for (let x = 0; x < w; x++) {
      const sx = Math.min(Math.max((x + 0.5) * fx - 0.5, 0), img.width - 1);
      const x0 = Math.floor(sx), x1 = Math.min(x0 + 1, img.width - 1), wx = sx - x0;
      const a = (y0 * width + x0) * 4, b = (y0 * width + x1) * 4;
      const c = (y1 * width + x0) * 4, d = (y1 * width + x1) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const k = BGR[ch];
        const top = data[a + k] + (data[b + k] - data[a + k]) * wx;
        const bottom = data[c + k] + (data[d + k] - data[c + k]) * wx;
        input[ch * S * S + y * S + x] = Math.round(top + (bottom - top) * wy);
      }
    }
  }
  return { input, ratio };
}

/** The runner's box with a quarter of margin, widened to the 3:4 of the pose network. */
export function cropAround(box: Box): Crop {
  const w = (box.x2 - box.x1) * 1.25, h = (box.y2 - box.y1) * 1.25;
  const aspect = POSE_WIDTH / POSE_HEIGHT;
  return {
    cx: (box.x1 + box.x2) / 2,
    cy: (box.y1 + box.y2) / 2,
    width: w > h * aspect ? w : h * aspect,
    height: w > h * aspect ? w / aspect : h,
  };
}

export function poseInput(img: Pixels, crop: Crop): Float32Array {
  const W = POSE_WIDTH, H = POSE_HEIGHT;
  const input = new Float32Array(3 * W * H);
  const { data, width, height } = img;
  const step = crop.width / W;
  // cv2.warpAffine places its samples on a grid of 1/32 pixel
  const grid = (v: number) => Math.round(v * 32) / 32;
  const at = (x: number, y: number, k: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : data[(y * width + x) * 4 + k];

  for (let y = 0; y < H; y++) {
    const sy = grid(crop.cy + (y - H / 2) * step), y0 = Math.floor(sy), wy = sy - y0;
    for (let x = 0; x < W; x++) {
      const sx = grid(crop.cx + (x - W / 2) * step), x0 = Math.floor(sx), wx = sx - x0;
      for (let ch = 0; ch < 3; ch++) {
        const p = at(x0, y0, ch), q = at(x0 + 1, y0, ch), r = at(x0, y0 + 1, ch), s = at(x0 + 1, y0 + 1, ch);
        const top = p + (q - p) * wx, bottom = r + (s - r) * wx;
        input[ch * W * H + y * W + x] = (Math.round(top + (bottom - top) * wy) - MEAN[ch]) / STD[ch];
      }
    }
  }
  return input;
}

/**
 * The people in the answer of the detector: a box and how sure it is in five numbers, the surest first; boxes of the same
 * person are left out by the network.
 * @param ratio of the detector's picture to the video's
 * @param least how sure it has to be
 */
export function boxesOf(answer: Float32Array, count: number, ratio: number, least: number): Box[] {
  const boxes: Box[] = [];
  for (let i = 0; i < count && answer[i * 5 + 4] > least; i++) {
    const [x1, y1, x2, y2] = answer.subarray(i * 5, i * 5 + 4);
    boxes.push({ x1: x1 / ratio, y1: y1 / ratio, x2: x2 / ratio, y2: y2 / ratio });
  }
  return boxes;
}
