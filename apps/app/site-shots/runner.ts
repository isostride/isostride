import { spawn } from 'node:child_process';
import type { Page } from '@playwright/test';
import { measure, report } from '../../../packages/core/motion';
import { PICTURE, runner } from '../tests/integration/motion/runner';

/**
 * A video of a runner for the picture of the Motion screen, and its analysis: a figure drawn from numbers (the runner the
 * tests of Motion measure), so that nobody's own video is on the public site. Needs ffmpeg.
 */
const FPS = 60, SECONDS = 4, HEIGHT = 178, AHEAD = 22, BEHIND = -42, STANCE = 0.31, SPM = 178;
/** How much closer the camera is than in the tests, and so the pixels of a centimetre (3.5 there). */
const CLOSER = 1.34, CM = 3.5 * CLOSER, GROUND = PICTURE.height * 0.9;
/** Pixels a second that the ground goes by: the speed of the foot on it. */
const SPEED = (AHEAD - BEHIND) * CM / (STANCE * 120 / SPM);

/** The runner of the tests from nearer, with what a picture needs and they do not: the elbow bent the same all the time, and the foot hanging from the shin while it is in the air. */
function poses() {
  const smooth = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
  return runner({ fps: FPS, seconds: SECONDS, spm: SPM, stance: STANCE, ahead: AHEAD, behind: BEHIND, bounce: 7, dip: 1, lift: 50, lean: 6, loss: 0.03, arm: (phase) => 0 - 38 * Math.cos(2 * Math.PI * phase) }).map((f) => {
    const x = f.x.map((v) => PICTURE.width / 2 + (v - PICTURE.width / 2) * CLOSER), y = f.y.map((v) => GROUND + (v - GROUND) * CLOSER);
    x[0] += 5 * CM; y[0] += 5 * CM;
    for (const [offset, shoulder, elbow, wrist, knee, ankle, ...foot] of [[0, 5, 7, 9, 13, 15, 19, 17, 18], [0.5, 6, 8, 10, 14, 16, 22, 20, 21]]) {
      const upper = Math.atan2(y[elbow] - y[shoulder], x[elbow] - x[shoulder]) - 92 * Math.PI / 180;
      x[wrist] = x[elbow] + 25 * CM * Math.cos(upper); y[wrist] = y[elbow] + 25 * CM * Math.sin(upper);
      const phase = (f.timestampMs / 1000 * SPM / 120 + offset) % 1, u = (phase - STANCE) / (1 - STANCE);
      if (u <= 0) continue;
      const shin = (Math.atan2(y[ankle] - y[knee], x[ankle] - x[knee]) + 2 * Math.PI) % (2 * Math.PI) - 72 * Math.PI / 180, turn = Math.max(0, shin) * smooth(u / 0.3) * smooth((1 - u) / 0.35);
      for (const k of foot) {
        const dx = x[k] - x[ankle], dy = y[k] - y[ankle];
        x[k] = x[ankle] + dx * Math.cos(turn) - dy * Math.sin(turn); y[k] = y[ankle] + dx * Math.sin(turn) + dy * Math.cos(turn);
      }
    }
    return { ...f, x, y };
  });
}

type Scene = { x: number[]; y: number[]; at: number; width: number; height: number; ground: number; cm: number };

/** Draws a frame in the page and gives it as a JPEG. The runner goes to the right, so the right side of the body is the near one. */
const draw = ({ x, y, at, width, height, ground, cm }: Scene) => {
  const w = window as never as { __c?: HTMLCanvasElement[] }, SMALL = 1 / 10;
  const [canvas, away] = w.__c ??= [1, SMALL].map((k) => Object.assign(document.createElement('canvas'), { width: width * k, height: height * k }));
  const near2d = canvas.getContext('2d')!, away2d = away.getContext('2d')!;
  // What is far away is drawn small and then made large: out of focus
  let c = away2d;
  c.setTransform(SMALL, 0, 0, SMALL, 0, 0);
  type P = [x: number, y: number];
  const down = (top: number, bottom: number, ...stops: string[]) => { const g = c.createLinearGradient(0, top, 0, bottom); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
  const band = (top: number, bottom: number, ...stops: string[]) => { c.fillStyle = down(top, bottom, ...stops); c.fillRect(0, top, width, bottom - top); };
  const odd = (n: number) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;

  // The sky, trees out of focus that go by slowly, grass, and the track at the speed of the run
  const far = height * 0.62, track = height * 0.71;
  band(0, far, '#a9c4ec', '#d5def6', '#f6e9e6');
  for (const [slow, step, tall, top, bottom] of [[0.05, 170, 150, '#a9bfc4', '#b9ccc9'], [0.11, 230, 215, '#6f978c', '#8db09b']] as const) {
    for (let i = -2; i < width / step + 3; i++) {
      const n = i + Math.floor(at * slow / step), size = tall * (0.7 + 0.5 * odd(n)), cx = n * step - at * slow, cy = far - size * 0.5;
      c.fillStyle = down(far - size, far, top, bottom);
      for (const [ox, oy, r] of [[-0.36, 0.12, 0.36], [0.34, 0.16, 0.34], [0, -0.12, 0.44], [0, 0.35, 0.5]]) { c.beginPath(); c.arc(cx + ox * size, cy + oy * size, r * size, 0, 7); c.fill(); }
    }
  }
  band(far - 6, track, '#86ab7c', '#6f9a68');
  c.fillStyle = '#f4f1f4'; c.fillRect(0, track - 58, width, 7);
  for (let i = -1; i < 9; i++) c.fillRect(i * 260 - (at * 0.45) % 260, track - 58, 8, 50);
  c = near2d;
  c.imageSmoothingQuality = 'high';
  c.drawImage(away, 0, 0, width, height);
  band(track, height, '#cf7059', '#b9543f', '#a24532');
  for (let i = 0; i < 900; i++) {
    const deep = odd(i + 0.3), py = track + 8 + (height - track) * deep, go = 0.72 + 0.5 * deep;
    c.fillStyle = i % 2 ? 'rgba(255,214,196,.16)' : 'rgba(70,16,8,.15)';
    c.fillRect(((odd(i) * width * 1.2 - at * go) % (width * 1.2) + width * 1.2) % (width * 1.2) - 60, py, 10 + 26 * deep, 1.5 + 1.5 * deep);
  }
  c.fillStyle = 'rgba(255,248,244,.92)';
  for (const [line, thick] of [[0.722, 5], [0.79, 7], [0.972, 12]]) c.fillRect(0, height * line, width, thick);

  // The shadow: wide under the body, darker where a foot is near the ground
  const shade = (cx: number, wide: number, tall: number, dark: number) => {
    c.save(); c.translate(cx, ground + 5); c.scale(1, tall / wide);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, wide);
    g.addColorStop(0, `rgba(46,12,8,${dark})`); g.addColorStop(0.55, `rgba(46,12,8,${dark * 0.6})`); g.addColorStop(1, 'rgba(46,12,8,0)');
    c.fillStyle = g; c.fillRect(-wide, -wide, 2 * wide, 2 * wide); c.restore();
  };
  shade(x[12], 62 * cm, 26, 0.5);
  for (const [heel, toe] of [[19, 17], [22, 20]]) { const high = (ground - Math.max(y[heel], y[toe])) / cm; if (high < 12) shade((x[heel] + x[toe]) / 2 + 2 * cm, 22 * cm, 15, 0.75 * (1 - high / 12)); }

  /** A smooth closed line through the points. */
  const shape = (points: P[], colour: string | CanvasGradient) => {
    c.fillStyle = colour; c.beginPath();
    points.forEach((p, i) => {
      const n = points.length, [o, q, r] = [points[(i + n - 1) % n], points[(i + 1) % n], points[(i + 2) % n]];
      if (!i) c.moveTo(...p);
      c.bezierCurveTo(p[0] + (q[0] - o[0]) / 6, p[1] + (q[1] - o[1]) / 6, q[0] - (r[0] - p[0]) / 6, q[1] - (r[1] - p[1]) / 6, ...q);
    });
    c.fill();
  };
  /** Places in centimetres along a line from one point to another, and across it to its left as one looks along it. */
  const along = (from: P, to: P) => {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]), e = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
    const put = (a: number, b: number): P => [from[0] + (a * e[0] + b * e[1]) * cm, from[1] + (a * e[1] - b * e[0]) * cm];
    const across = (half: number, ...stops: string[]) => { const g = c.createLinearGradient(...put(0, -half), ...put(0, half)); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
    return { put, across, long: long / cm };
  };
  const at2 = (k: number): P => [x[k], y[k]];
  type Tones = [dark: string, mid: string, light: string];
  /** A limb by its half-widths: [share of the length, half-width to the back, half-width to the front] in centimetres. */
  const limb = (from: P, to: P, tones: Tones, widths: [number, number, number][]) => {
    const { put, across, long } = along(from, to);
    shape([...widths.map(([s, back]) => put(s * long, -back)), ...[...widths].reverse().map(([s, , front]) => put(s * long, front))], across(9, ...tones));
  };

  const leg = (hip: number, knee: number, ankle: number, heel: number, toe: number, skin: Tones, shorts: Tones, shoe: Tones, sole: string) => {
    limb(at2(knee), at2(ankle), skin, [[-0.1, 3.5, 4], [0.03, 5, 5.2], [0.28, 6.6, 4.5], [0.55, 5, 3.7], [0.85, 2.9, 2.8], [1.03, 3, 3]]);
    limb(at2(hip), at2(knee), skin, [[0, 8, 8], [0.35, 8.4, 8.4], [0.7, 6.6, 7], [0.93, 5.1, 5.7], [1.07, 4, 4.4]]);
    limb(at2(hip), at2(knee), shorts, [[-0.2, 6, 5], [-0.03, 10.4, 9], [0.25, 10.8, 9.8], [0.52, 10, 9.6], [0.56, 9.6, 9.2], [0.55, 4, 4]]);
    const { put, across } = along(at2(heel), at2(toe));
    limb(at2(ankle), put(3.4, 5), ['#c9cbd6', '#f4f4f8', '#ffffff'], [[-0.9, 3.1, 3.1], [0, 3.4, 3.4], [1, 3.6, 3.6]]);
    shape([put(-3.2, 1), put(-3.6, 4.5), put(-2.4, 8.6), put(0.4, 8.2), put(5.4, 8), put(8.6, 8.4), put(12, 6), put(18, 4.2), put(23, 3), put(24.8, 1), put(12, 0.6)], across(9, shoe[0], shoe[1], shoe[2]));
    shape([put(-3.6, 2.2), put(-4.6, 0.6), put(-3.6, -1.1), put(6, -1.1), put(17, -1.1), put(23, -0.2), put(25.8, 2), put(23, 1.6), put(15, 1.5), put(6, 2.1)], sole);
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 0.7 * cm; c.lineCap = 'round';
    c.beginPath(); c.moveTo(...put(3, 2.6)); c.quadraticCurveTo(...put(8, 3), ...put(10.4, 6)); c.stroke();
  };
  const arm = (shoulder: number, elbow: number, wrist: number, skin: Tones, shirt: Tones) => {
    limb(at2(shoulder), at2(elbow), skin, [[0, 4.6, 4.6], [0.4, 4.5, 4.8], [0.85, 3.5, 3.6], [1.08, 2.6, 2.6]]);
    limb(at2(elbow), at2(wrist), skin, [[-0.1, 2.6, 2.6], [0.1, 3.7, 3.6], [0.35, 3.8, 3.8], [0.8, 2.5, 2.5], [1.05, 2.3, 2.3]]);
    const { put, across, long } = along(at2(elbow), at2(wrist));
    // A loose fist, its thumb on top
    shape([put(long - 0.6, -2.3), put(long + 3, -3.6), put(long + 7.4, -3.2), put(long + 8.6, -0.4), put(long + 7.4, 2.6), put(long + 3.4, 3.4), put(long - 0.6, 2.4)], across(5, ...skin));
    shape([put(long + 1.4, 2.2), put(long + 4.6, 3.9), put(long + 7.6, 3), put(long + 6.8, 1.7), put(long + 3.6, 1.7)], skin[2]);
    limb(at2(shoulder), at2(elbow), shirt, [[-0.24, 3.4, 3.4], [-0.1, 6.4, 6], [0.2, 6.7, 6.5], [0.55, 6.1, 6.1], [0.59, 5.6, 5.6], [0.58, 2, 2]]);
  };

  const near: Tones = ['#9c6248', '#c98f6e', '#e3b18f'], shade2: Tones = ['#6f4433', '#8e5d47', '#9d6b53'];
  arm(5, 7, 9, shade2, ['#27348f', '#3244ab', '#3b4fbd']);
  leg(11, 13, 15, 19, 17, shade2, ['#0d1122', '#151a30', '#1c223c'], ['#a13a1f', '#bb4a29', '#c65833'], '#b9b6bd');

  // Neck and head: the face looks to the right
  const body = along(at2(12), at2(6)), top = body.long;
  const head = (f: number, up: number): P => [x[0] + (f - 9.6) * cm, y[0] - (up + 2) * cm];
  limb([x[6] + 0.5 * cm, y[6] + 3 * cm], head(-1.5, -5), near, [[0, 7, 7], [0.45, 6, 5.6], [1, 6, 5.4]]);
  const face = c.createLinearGradient(...head(-9, 0), ...head(10, 2));
  face.addColorStop(0, near[0]); face.addColorStop(0.55, near[1]); face.addColorStop(1, near[2]);
  shape([head(7.6, 6), head(8.4, 2.6), head(8.2, 0.9), head(9.5, -1.4), head(10.5, -2.7), head(8.8, -3.7), head(9.1, -5), head(8.5, -5.9), head(8.7, -7.2), head(7.9, -9.6), head(5.4, -10.8), head(0.5, -8.8), head(-3.4, -5.4), head(-8.4, -3), head(-9.6, 3), head(-6, 9.6), head(1, 11.4), head(5.6, 9.4)], face);
  shape([head(7.9, 5.6), head(7.2, 9), head(3, 12.4), head(-3.4, 12.6), head(-9, 8.8), head(-10.9, 2.8), head(-9.7, -3.4), head(-6.6, -5.8), head(-4.4, -4), head(-3.6, -0.6), head(-1.6, 1.4), head(0.6, 0.2), head(1.6, 2.6), head(3.4, 5)], down(y[0] - 15 * cm, y[0] + 4 * cm, '#4a352c', '#2b1e1a'));
  shape([head(-2.6, 0.6), head(-0.6, 0.9), head(-0.3, -1), head(-1.6, -3), head(-2.8, -1.6)], near[1]);
  // A headband and sports glasses
  c.lineCap = 'butt'; c.strokeStyle = '#6d3df0'; c.lineWidth = 2.6 * cm; c.beginPath(); c.moveTo(...head(8.2, 6)); c.quadraticCurveTo(...head(-1, 6.6), ...head(-10.4, 2.6)); c.stroke();
  c.strokeStyle = '#1b2036'; c.lineWidth = 0.8 * cm; c.beginPath(); c.moveTo(...head(5, 1.9)); c.lineTo(...head(-1.6, 1)); c.stroke();
  shape([head(8.9, 2.7), head(9.2, 0.6), head(7.6, -1.2), head(5, -0.8), head(4, 1.4), head(5.4, 2.8)], '#1b2036');
  c.strokeStyle = '#8d5540'; c.lineWidth = 0.45 * cm; c.lineCap = 'round'; c.beginPath(); c.moveTo(...head(8.6, -5.5)); c.lineTo(...head(6.6, -5.8)); c.stroke();

  leg(12, 14, 16, 22, 20, near, ['#141a33', '#222a4d', '#303a66'], ['#e24a22', '#ff6a3d', '#ff8a5c'], '#ffffff');
  // The shirt over the shorts. `put` goes up the trunk, its left is the back
  const T = (f: number, up: number) => body.put(up, -f);
  const cloth: Tones = ['#5b74f5', '#4159e2', '#2c3fb4'];
  shape([T(-10.8, -5), T(-10.4, 3), T(-8.4, 15), T(-10.4, 29), T(-11.2, 40), T(-8, top - 2), T(-4.4, top + 3.4), T(1, top + 1.2), T(5.4, top + 1.6), T(9, top - 5), T(11, 38), T(10.2, 26), T(9, 14), T(9.8, 3), T(10.4, -4.4), T(0, -6)], body.across(12, ...cloth));
  c.lineCap = 'round'; c.strokeStyle = 'rgba(20,28,96,.22)'; c.lineWidth = 0.8 * cm;
  for (const [a, b, d, e, f, g] of [[-9, 8, -3, 11, 2, 8], [8.6, 18, 3, 16, -1, 19], [-8, 22, -4, 21, 0, 24]]) { c.beginPath(); c.moveTo(...T(a, b)); c.quadraticCurveTo(...T(d, e), ...T(f, g)); c.stroke(); }
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 0.9 * cm; c.beginPath(); c.moveTo(...T(-4.6, top + 2.8)); c.quadraticCurveTo(...T(1, top - 0.6), ...T(5.6, top + 1.4)); c.stroke();
  arm(6, 8, 10, near, ['#2f43bd', '#4a63ea', '#6e86ff']);
  return canvas.toDataURL('image/jpeg', 0.95).slice(23);
};

export async function filmed(page: Page): Promise<{ video: Buffer; analysis: object; summary: object }> {
  const frames = poses(), { width, height } = PICTURE, chunks: Buffer[] = [];
  const ffmpeg = spawn('ffmpeg', ['-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '22', '-deadline', 'realtime', '-cpu-used', '6', '-g', '15', '-pix_fmt', 'yuv420p', '-f', 'webm', '-'], { stdio: ['pipe', 'pipe', 'inherit'] });
  ffmpeg.stdout.on('data', (d: Buffer) => chunks.push(d));
  const ended = new Promise<void>((done, failed) => { ffmpeg.on('error', failed); ffmpeg.on('close', (code) => (code ? failed(new Error(`ffmpeg: ${code}`)) : done())); });
  for (const { x, y, timestampMs } of frames) ffmpeg.stdin.write(Buffer.from(await page.evaluate(draw, { x, y, at: SPEED * timestampMs / 1000, width, height, ground: GROUND, cm: CM }), 'base64'));
  ffmpeg.stdin.end();
  await ended;
  const options = { heightCm: HEIGHT, segments: {}, side: 'auto', view: 'side', step: 1, depth: false, strobe: false, from: 0, to: null } as const;
  const found = report(frames, width, height, HEIGHT, measure(frames, width, height, options)), { run, evaluation } = found;
  return {
    video: Buffer.concat(chunks),
    analysis: { id: 'demo', fileName: 'demo.webm', options, report: found, poses: frames, video: { width, height, codec: 'vp9', fps: FPS, seconds: SECONDS } },
    summary: {
      id: 'demo', seconds: run.analysis_duration_s, score: evaluation.overall_score, grade: evaluation.grade, cadence: run.cadence_spm, contactMs: run.avg_ground_contact_ms, bounceCm: run.vertical_oscillation_cm,
      leanDegrees: run.avg_trunk_lean, aheadCm: run.avg_overstride_cm, slowMotion: false, view: run.camera_view, heightCm: HEIGHT, hasVideo: true, video: 'video.webm', bytes: 0,
    },
  };
}
