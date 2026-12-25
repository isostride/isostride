/**
 * The networks: fetched once, checked against a fixed checksum and kept in this browser.
 * All three are published under the Apache License 2.0.
 */

export interface Model {
  file: string;
  bytes: number;
  sha256: string;
  /** Public copies, each fixed to one version: what the files on the app's host are copies of. */
  sources: string[];
}

const hub = (repository: string, version: string, path: string) => `https://huggingface.co/${repository}/resolve/${version}/${path}`;

export const MODELS = {
  detector: {
    file: 'yolox_m_8xb8-300e_humanart-c2c7a14a.onnx', bytes: 101400344,
    sha256: '3dea6513388889f0fff4b77bf7a26013600321b9eb9ceb0e9a400a82572f5f23',
    sources: [
      hub('SceneWorks/dwpose-onnx', 'c330a9609201343576b8b69d222e38c1486d2854', 'yolox_m_8xb8-300e_humanart-c2c7a14a.onnx'),
      hub('CristianLazoQuispe/wholebodypose-weights', '05f413371e19f49c7637a212bc7bdcf527272c28', 'rtmpose/yolox_m_8xb8-300e_humanart-c2c7a14a.onnx'),
    ],
  },
  pose: {
    file: 'rtmw3d-x_8xb64_cocktail14-384x288-b0a0eab7_20240626.onnx', bytes: 369330857,
    sha256: '4a289c0e99d47eb595e99679d9d4a2d1def1b4241f9adcbafba44b9ff585ebcd',
    sources: [hub('Soykaf/RTMW3D-x', 'a4f0d54c52ee44ee4e1dda1936d714490c6234d2', 'onnx/rtmw3d-x_8xb64_cocktail14-384x288-b0a0eab7_20240626.onnx')],
  },
  depth: {
    file: 'depth_anything_v2_small_fp16.onnx', bytes: 49642442,
    sha256: '2df6223f206b5164e21f664ace61dabeb9bb6a49b8b5a3e00510b4807d0f5b04',
    sources: [hub('onnx-community/depth-anything-v2-small', '4472b7362082ad9968fee890ca0f1e5aca36b93d', 'onnx/model_fp16.onnx')],
  },
} satisfies Record<string, Model>;
export type ModelName = keyof typeof MODELS;

const CACHE = 'isostride-motion-models';
const keyOf = (model: Model) => `/models/${model.sha256}`;

/**
 * Where the networks are: the app's own host, which is all its content security policy lets a page reach (requirement
 * "Networks from the app's host"). `npm run dev`, which has no such files, takes the public copies.
 */
const HOST = process.env.NEXT_PUBLIC_MOTION_MODELS ?? '/models/';
const addresses = (model: Model) => [HOST + model.file, ...(process.env.NODE_ENV === 'development' ? model.sources : [])];

export async function loadModel(name: ModelName, onProgress: (done: number, total: number) => void): Promise<Uint8Array> {
  const model = MODELS[name];
  // Private windows of some browsers have no cache: the network then comes anew each time
  const cache = await caches.open(CACHE).catch(() => null);
  // A kept one that cannot be read, or was damaged, is fetched again: with it no analysis would ever start
  const kept = await cache?.match(keyOf(model)).then(async found => found && new Uint8Array(await found.arrayBuffer())).catch(() => new Uint8Array());
  if (kept) {
    if (kept.length === model.bytes && await sha256(kept) === model.sha256) { onProgress(model.bytes, model.bytes); return kept; }
    await cache!.delete(keyOf(model)).catch(() => false);
  }
  const problems: string[] = [];
  for (const url of addresses(model)) {
    try {
      const bytes = await download(url, model, onProgress);
      if (await sha256(bytes) !== model.sha256) throw new Error('not the expected file');
      await cache?.put(keyOf(model), new Response(bytes)).catch(() => { /* no room: works without */ });
      return bytes;
    } catch (error) {
      problems.push(`${new URL(url, location.href).host}: ${error instanceof Error ? error.message : error}`);
    }
  }
  throw new Error(`Could not fetch ${model.file} (${problems.join('; ')})`);
}

async function download(url: string, model: Model, onProgress: (done: number, total: number) => void) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(model.bytes);
  let at = 0;
  for (const reader = response.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > bytes.length) { void reader.cancel(); throw new Error('longer than expected'); }
    bytes.set(value, at);
    at += value.length;
    onProgress(at, bytes.length);
  }
  if (at !== bytes.length) throw new Error('ended too early');
  return bytes;
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** The networks this browser already has. */
export async function keptModels(): Promise<ModelName[]> {
  const cache = await caches.open(CACHE).catch(() => null);
  if (!cache) return [];
  const names = Object.keys(MODELS) as ModelName[];
  const kept = await Promise.all(names.map(n => cache.match(keyOf(MODELS[n]))));
  return names.filter((_, i) => kept[i]);
}

export const forgetModels = () => caches.delete(CACHE);
