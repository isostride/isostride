/** How far each part of the picture is, as a coloured video. */
import * as ort from 'onnxruntime-web/webgpu';
import { loadModel } from '@isostride/core/motion';
import { type Backend, openSession } from './pose';

const LONGEST = 518, PATCH = 14;   // the network takes sides that are multiples of 14
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

/** OpenCV's "inferno": near is bright. Red, green and blue of 256 steps. */
const COLOURS = Uint8Array.from(atob('AAAEAQAFAQEGAQEIAgEKAgIMAgIOAwIQBAMSBAMUBQQXBgQZBwUbCAUdCQYfCgciCwckDAgmDQgpDgkrEAktEQowEgoyFAs0FQs3Fgs5GAw8GQw+GwxBHAxDHgxFHwxIIQxKIwxMJAxPJgxRKAtTKQtVKwtXLQtZLwpbMQpcMgpeNApfNglhOAliOQljOwlkPQllPglmQApnQgpoRApoRQppRwtqSQtqSgxrTAxrTQ1sTw1sUQ5sUg5tVA9tVQ9tVxBuWRBuWhFuXBJuXRJuXxNuYRNuYhRuZBVuZRVuZxZuaRZuahdubBhubRhubxlucRluchpudBpudRtudxxteBxteh1tfB1tfR5tfx5sgB9sgiBshCBrhSFrhyFriCJqiiJqjCNpjSNpjyRpkCVokiVokyZnlSZnlydmmCdmmihlmylknSlknypjoCpjoitioyxhpSxgpi1gqC5fqS5eqy9erTBdrjBcsDFbsTJaszJatDNZtjRYtzVXuTVWujZVvDdUvThTvzlSwDpRwTpQwztPxDxOxj1Nxz5MyD9LykBKy0FJzEJIzkNHz0RG0EVF0kZE00dD1EhC1UpB10s/2Ew+2U092k4821A73VE63lI431M34FU24VY14lc041kz5Fox5Vww5l0v514u6GAt6WEr6mMq62Qp62Yo7Gcm7Wkl7mok72wj724h8G8g8XEf8XMd8nQc83Yb83gZ9HkY9XsX9X0V9n4U9oAT94IS94QQ+IUP+IcO+IkM+YsL+YwK+Y4J+pAI+pIH+pQH+5YG+5cG+5kG+5sG+50H/J8H/KEI/KMJ/KUK/KYM/KgN/KoP/KwR/K4S/LAU/LIW/LQY+7Ya+7gd+7of+7wh+74j+sAm+sIo+sQq+sYt+ccv+cky+cs1+M03+M8699E999NA9tVD9tdG9dlJ9dtM9N1P9N9T9OFW8+Na8+Vd8uZh8uhl8upp8ext8e1x8e918fF58vJ98vSC8/WG8/aK9PiO9fmS9vqW+Pua+fyd+v2h/P+k'), c => c.charCodeAt(0));

export class DepthEstimator {
  private session: ort.InferenceSession;
  readonly width: number;
  readonly height: number;
  private ctx: OffscreenCanvasRenderingContext2D;

  private constructor(session: ort.InferenceSession, width: number, height: number) {
    this.session = session;
    const scale = LONGEST / Math.max(width, height);
    const side = (v: number) => Math.ceil(Math.trunc(v * scale) / PATCH) * PATCH;
    this.width = side(width);
    this.height = side(height);
    this.ctx = new OffscreenCanvas(this.width, this.height).getContext('2d', { willReadFrequently: true })!;
    this.ctx.imageSmoothingQuality = 'high';
  }

  static async load(backend: Backend, width: number, height: number, onProgress: (done: number, total: number) => void) {
    // The network counts in half precision, which not every graphics card can
    const half = backend === 'webgpu' && (await navigator.gpu?.requestAdapter())?.features.has('shader-f16');
    return new DepthEstimator(await openSession(await loadModel('depth', onProgress), half ? 'webgpu' : 'wasm'), width, height);
  }

  release = () => this.session.release();

  /** A picture of the depth, in the size of the network's answer. */
  async estimate(picture: OffscreenCanvas): Promise<ImageData> {
    const { width: w, height: h } = this;
    this.ctx.drawImage(picture, 0, 0, w, h);
    const { data } = this.ctx.getImageData(0, 0, w, h);
    const input = new Float32Array(3 * w * h);
    for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++)
      input[c * w * h + i] = (data[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    const result = await this.session.run({ [this.session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, h, w]) });
    const out = result[this.session.outputNames[0]];
    const [rows, columns] = out.dims.slice(-2);
    return coloured(await out.getData() as Float32Array, columns, rows);
  }
}

export function coloured(depth: Float32Array, width: number, height: number): ImageData {
  let low = Infinity, high = -Infinity;
  for (const v of depth) { if (v < low) low = v; if (v > high) high = v; }
  const scale = high - low > 1e-6 ? 255 / (high - low) : 0;
  const image = new ImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    const step = Math.trunc((depth[i] - low) * scale) * 3;
    image.data.set([COLOURS[step], COLOURS[step + 1], COLOURS[step + 2], 255], i * 4);
  }
  return image;
}
