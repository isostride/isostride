import * as ort from 'onnxruntime-web/webgpu';
import { type Box, loadModel, MODELS } from '@isostride/core/motion';
import { cropAround, DETECT_SIZE, detectorInput, type Pixels, POSE_HEIGHT, POSE_WIDTH, poseInput } from './pixels';

// Bundled, onnxruntime does not know its own address, so it is told where its WebAssembly is: a file of the build, under
// the app's own policy. One thread: the page is not cross-origin isolated, and the loader inside the bundle then serves.
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL(new URL('onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm', import.meta.url).href, location.origin).href };

const SCORE_MIN = 0.3;
const Z_RANGE = 2.1744869;   // metres, as in rtmlib
export const LANDMARKS = 133;

export type Backend = 'webgpu' | 'wasm';

export interface Pose {
  x: number[];        // frame pixels
  y: number[];
  z: number[];        // metres from the pelvis
  score: number[];
}

export const openSession = (bytes: Uint8Array, backend: Backend) =>
  ort.InferenceSession.create(bytes, { executionProviders: [backend], graphOptimizationLevel: 'all' });

export class PoseEstimator {
  private detector: ort.InferenceSession;
  private body: ort.InferenceSession;

  private constructor(detector: ort.InferenceSession, body: ort.InferenceSession) {
    this.detector = detector;
    this.body = body;
  }

  static async load(backend: Backend, onProgress: (done: number, total: number) => void): Promise<PoseEstimator> {
    const names = ['detector', 'pose'] as const;
    const done = [0, 0];
    // One after the other: the bytes of a network are needed only until its session stands
    const sizes = names.map(n => MODELS[n].bytes);
    const load = async (i: 0 | 1) => {
      const bytes = await loadModel(names[i], d => {
        done[i] = d;
        onProgress(done[0] + done[1], sizes[0] + sizes[1]);
      });
      return openSession(bytes, backend);
    };
    const detector = await load(0);
    return new PoseEstimator(detector, await load(1));
  }

  /** Everybody in the picture, first whoever the detector is surest of. */
  async people(img: Pixels): Promise<Box[]> {
    const { input, ratio } = detectorInput(img);
    const tensor = new ort.Tensor('float32', input, [1, 3, DETECT_SIZE, DETECT_SIZE]);
    const out = (await this.detector.run({ [this.detector.inputNames[0]]: tensor }))[this.detector.outputNames[0]];
    const data = await out.getData() as Float32Array, boxes: Box[] = [];
    // A box and how sure it is in five numbers, the surest first; boxes of the same person are left out by the network
    for (let i = 0; i < out.dims[1] && data[i * 5 + 4] > SCORE_MIN; i++) {
      const [x1, y1, x2, y2] = data.subarray(i * 5, i * 5 + 4);
      boxes.push({ x1: x1 / ratio, y1: y1 / ratio, x2: x2 / ratio, y2: y2 / ratio });
    }
    return boxes;
  }

  /** The body of whoever is in the box; without one, as in rtmlib, of whoever is in the picture. */
  async pose(img: Pixels, box: Box = { x1: 0, y1: 0, x2: img.width, y2: img.height }): Promise<Pose> {
    const crop = cropAround(box);
    const pixels = poseInput(img, crop);
    const tensor = new ort.Tensor('float32', pixels, [1, 3, POSE_HEIGHT, POSE_WIDTH]);
    const out = await this.body.run({ [this.body.inputNames[0]]: tensor });
    const [sx, sy, sz] = await Promise.all(this.body.outputNames.map(n => out[n].getData() as Promise<Float32Array>));

    const x: number[] = [], y: number[] = [], z: number[] = [], score: number[] = [];
    for (let k = 0; k < LANDMARKS; k++) {
      const px = peak(sx, k), py = peak(sy, k), pz = peak(sz, k);
      const s = Math.min(px.value, py.value);
      const found = s > 0;
      // The networks answer on a grid of half a pixel of their input
      x.push((found ? px.at : -1) / 2 / POSE_WIDTH * crop.width + crop.cx - crop.width / 2);
      y.push((found ? py.at : -1) / 2 / POSE_HEIGHT * crop.height + crop.cy - crop.height / 2);
      z.push(((found ? pz.at : -1) / 2 / (POSE_HEIGHT / 2) - 1) * Z_RANGE);
      score.push(s);
    }
    return { x, y, z, score };
  }
}

function peak(data: Float32Array, landmark: number): { at: number; value: number } {
  const n = data.length / LANDMARKS, from = landmark * n;
  let at = 0, value = -Infinity;
  for (let i = 0; i < n; i++) if (data[from + i] > value) { value = data[from + i]; at = i; }
  return { at, value };
}
