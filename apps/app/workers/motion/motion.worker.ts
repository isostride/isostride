/** The whole analysis, beside the page: decoding, networks, metrics, pictures. */
import { type AnalysisOptions, type AnalysisResult, type Answer, background, type Box, type ChartsData, contactsOf, drawOverlay, drawSkeleton, follow, JOINT_NAMES, type JointName, label, measure, median, onlyTheRunner, type People, PERSON_SURE, type Phase, type PoseFrame, type Progress, report, type Report, type Request, type Row, runnerSeen, stillShown } from '@isostride/core/motion';
import { DepthEstimator } from './depth';
import { CannotDecode, type Frame, openVideo, pixelReader, sizeWithin, type Video, videoWriter } from './frames';
import type { Pixels } from './pixels';
import { type Backend, PoseEstimator } from './pose';

const say = (answer: Answer) => postMessage(answer);
const progress = (phase: Phase, done: number, total: number, more: Pick<Progress, 'perFrameMs' | 'again'> = {}) =>
  say({ type: 'progress', progress: { phase, done, total, ...more } });

class NoRunner extends Error {}
/** Used by the analysis; the rest of the 133 are face and hands. */
const USED = 23;
const BACKGROUND_FRAMES = 30;

/** The networks stay loaded between analyses. */
let loaded: Promise<{ estimator: PoseEstimator; backend: Backend }> | null = null;
async function networks() {
  const load = async () => {
    const backend = await bestBackend();
    return { backend, estimator: await PoseEstimator.load(backend, (done, total) => progress('models', done, total)) };
  };
  loaded ??= load();
  return loaded.catch(error => { loaded = null; throw error; });
}
const bestBackend = async (): Promise<Backend> => await navigator.gpu?.requestAdapter().catch(() => null) ? 'webgpu' : 'wasm';

addEventListener('message', async (message: MessageEvent<Request>) => {
  // Only the page that started this worker speaks to it, and its messages have no source window
  if (message.source !== null) return;
  const { data } = message;
  try {
    if (data.type === 'analyse') say({ type: 'analysed', result: await analyse(data.file, data.options, data.poses) });
    else say({ type: 'rendered', video: await render(data.file, data.charts, data.label) });
  } catch (error) {
    console.error(error);
    say({ type: 'failed', code: error instanceof NoRunner ? 'no-runner' : error instanceof CannotDecode ? 'codec' : 'other', message: error instanceof Error ? error.message : String(error) });
  }
});

async function analyse(file: Blob, options: AnalysisOptions, known?: PoseFrame[]): Promise<AnalysisResult> {
  const { step, heightCm } = options;
  const video = await openVideo(file);
  try {
    const { width, height, times } = video;
    if (times.length < 2) throw new Error('The video has no frames');
    const from = times.findIndex(t => t >= options.from - 0.0005);
    const to = options.to === null ? times.length : times.findLastIndex(t => t <= options.to! + 0.0005) + 1;
    if (from < 0 || to - from < 2 * step) throw new Error('Too few frames in this part of the video');

    const backend = known ? await bestBackend() : (await networks()).backend;
    const poses = onlyTheRunner(known ?? await findPoses(video, from, to, step, options.personSure ?? PERSON_SURE));
    const seen = poses.filter(p => runnerSeen(p.score));
    if (seen.length < 2) throw new NoRunner('No runner found');

    progress('body', 0, 1);
    const measured = measure(poses, width, height, options);
    const videoFps = 1 / median(times.slice(1).map((t, i) => t - times[i]));
    const found = report(poses, width, height, heightCm, measured);

    return {
      report: found, poses, backend,
      video: { width, height, codec: video.codec, fps: videoFps, seconds: times.at(-1)! + 1 / videoFps },
      thumbnail: await thumbnail(video, found.charts),
      depth: options.depth ? await unlessFailed(depthVideo(video, poses, backend)) : null,
      strobe: options.strobe ? await unlessFailed(strobePicture(video, poses, found)) : null,
    };
  } finally {
    video.close();
  }
}

/** An addition that fails must not take the whole analysis with it; the page says that it is missing. */
const unlessFailed = <T>(made: Promise<T>): Promise<T | null> => made.catch(error => { console.error(error); return null; });

async function findPoses(video: Video, from: number, to: number, step: number, personSure: number): Promise<PoseFrame[]> {
  const { estimator } = await networks();
  const reader = pixelReader(video.width, video.height);
  const poseIn = async ({ index, timestampMs }: Omit<Frame, 'sample'>, img: Pixels, box?: Box): Promise<PoseFrame> => {
    const { x, y, z, score } = await estimator.pose(img, box);
    const used = (v: number[]) => v.slice(0, USED);
    return { index, timestampMs, x: used(x), y: used(y), z: used(z), score: used(score) };
  };
  const total = Math.ceil((to - from) / step), poses: PoseFrame[] = [], people: People[] = [];
  progress('pose', 0, total);
  const started = performance.now();
  for await (const { sample, ...frame } of video.frames(from, to, step)) {
    const img = reader.read(sample), boxes = await estimator.people(img, personSure);
    people.push({ timestampMs: frame.timestampMs, boxes });
    poses.push(await poseIn(frame, img, boxes[0]));
    progress('pose', poses.length, total, { perFrameMs: (performance.now() - started) / poses.length });
  }

  // Again where that was somebody else, or nobody was found
  const again = new Map(follow(people, video.width).flatMap((box, i) => box && box !== people[i].boxes[0] ? [[poses[i].index, { i, box }]] : []));
  const places = [...again.keys()];
  let done = 0;
  if (places.length) for await (const { sample, ...frame } of video.frames(places[0], places[places.length - 1] + 1)) {
    const wrong = again.get(frame.index);
    if (!wrong) { sample.close(); continue; }
    poses[wrong.i] = await poseIn(frame, reader.read(sample), wrong.box);
    progress('pose', ++done, places.length, { again: true });
  }
  return poses;
}

// ── Pictures ─────────────────────────────────────────────────────────────────

const spotsOf = (row: Row, width: number, height: number) => Object.fromEntries(JOINT_NAMES.flatMap((name): [JointName, [number, number]][] => {
  const joint = row[name];
  return joint && joint[2] > 0.3 ? [[name, [joint[0] * width, joint[1] * height]]] : [];
}));
const unitOf = (width: number, height: number) => Math.max(1, Math.max(width, height) / 900);

/** The middle of the run, cut to the runner. */
async function thumbnail(video: Video, charts: ChartsData): Promise<Blob> {
  const row = charts.rows[charts.rows.length >> 1];
  const canvas = new OffscreenCanvas(320, 400), ctx = canvas.getContext('2d')!;
  const found = Object.values(spotsOf(row, video.width, video.height));
  const spots = found.length ? found : [[0, 0], [video.width, video.height]];
  const xs = spots.map(s => s[0]), ys = spots.map(s => s[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const tall = Math.min(video.height, video.width * 1.25, Math.max(Math.max(...ys) - Math.min(...ys), (Math.max(...xs) - Math.min(...xs)) * 1.25) * 1.35);
  const wide = tall * 0.8;
  const x = Math.min(Math.max(cx - wide / 2, 0), video.width - wide), y = Math.min(Math.max(cy - tall / 2, 0), video.height - tall);
  for await (const { sample } of video.frames(row.f, row.f + 1)) {
    sample.draw(ctx, x, y, wide, tall, 0, 0, canvas.width, canvas.height);
    sample.close();
  }
  return canvas.convertToBlob({ type: 'image/webp', quality: 0.8 });
}

async function depthVideo(video: Video, poses: PoseFrame[], backend: Backend): Promise<Blob> {
  const { width, height } = sizeWithin(video.width, video.height, 1280);
  const estimator = await DepthEstimator.load(backend, video.width, video.height, (done, total) => progress('models', done, total));
  try {
    return await depthPictures(video, poses, estimator, width, height);
  } finally {
    await estimator.release();
  }
}

async function depthPictures(video: Video, poses: PoseFrame[], estimator: DepthEstimator, width: number, height: number): Promise<Blob> {
  const picture = new OffscreenCanvas(estimator.width, estimator.height), answer = new OffscreenCanvas(1, 1);
  const canvas = new OffscreenCanvas(width, height), writer = await videoWriter(canvas);
  const ctx = canvas.getContext('2d')!, small = picture.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const first = poses[0].index, step = poses[1].index - first;
  let done = 0;
  for await (const { index, sample } of video.frames(first, poses.at(-1)!.index + 1, step)) {
    progress('depth', done, poses.length);
    sample.draw(small, 0, 0, picture.width, picture.height);
    sample.close();
    const image = await estimator.estimate(picture);
    answer.width = image.width; answer.height = image.height;
    answer.getContext('2d')!.putImageData(image, 0, 0);
    ctx.drawImage(answer, 0, 0, width, height);
    // The first picture also stands for what is before it, so that both videos have the same times
    const start = done ? video.times[index] : 0;
    await writer.add(start, (video.times[index + step] ?? video.times[index] + 1 / 30) - start);
    done++;
  }
  progress('depth', done, poses.length);
  return writer.finish();
}

/** All landings of the run in one picture. The camera has to stand still. */
async function strobePicture(video: Video, poses: PoseFrame[], { run, charts }: Report): Promise<Blob | null> {
  const rows = contactsOf(run.landing_events).map(place => charts.rows[place]);
  if (rows.length < 2) return null;
  const { width, height } = sizeWithin(video.width, video.height, 1920);
  const reader = pixelReader(width, height), frames: Uint8ClampedArray[] = [];
  const first = poses[0].index, count = poses.at(-1)!.index - first + 1;
  const step = Math.max(1, Math.floor(count / BACKGROUND_FRAMES));
  for await (const { sample } of video.frames(first, first + count, step)) {
    if (frames.length === BACKGROUND_FRAMES) { sample.close(); continue; }
    frames.push(new Uint8ClampedArray(reader.read(sample).data));
    progress('strobe', frames.length, BACKGROUND_FRAMES + 1);
  }
  const ctx = reader.canvas.getContext('2d')!;
  ctx.putImageData(new ImageData(background(frames), width, height), 0, 0);
  ctx.lineCap = 'round';
  for (const row of rows) drawSkeleton(ctx, spotsOf(row, width, height), unitOf(width, height));
  return reader.canvas.convertToBlob({ type: 'image/png' });
}

/** The analysed part of the video with the skeleton and the angles on it. */
async function render(file: Blob, charts: ChartsData, lines: string[]): Promise<Blob> {
  const video = await openVideo(file);
  try {
    const { width, height } = sizeWithin(video.width, video.height, 1920);
    const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d')!;
    const writer = await videoWriter(canvas);
    const { rows } = charts, first = rows[0].f, last = rows.at(-1)!.f, unit = unitOf(width, height);
    const place = { x: 0, y: 0, width, height, unit };
    const layers = { skeleton: true, angles: true, trunk: false, ankleLean: false, projection3d: false };
    let at = 0;
    for await (const { index, sample } of video.frames(first, last + 1)) {
      while (at + 1 < rows.length && rows[at + 1].f <= index) at++;
      sample.draw(ctx, 0, 0, width, height);
      sample.close();
      if (stillShown(rows[at], video.times[index], charts.fps)) drawOverlay(ctx, rows[at], place, layers, charts);
      lines.forEach((line, i) => label(ctx, line, 10 * unit, (20 + i * 22) * unit, '#fff', unit));
      const start = video.times[index];
      await writer.add(start - video.times[first], (video.times[index + 1] ?? start + 1 / 30) - start);
      progress('pose', index - first + 1, last - first + 1);
    }
    return await writer.finish();
  } finally {
    video.close();
  }
}
