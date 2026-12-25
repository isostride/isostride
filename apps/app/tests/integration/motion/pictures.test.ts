/** Films in which the same picture is shown again: made slower afterwards, or brought to a higher frame rate. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type PoseFrame, type RunMetrics, analyseGait } from '@isostride/core/motion';
import { noise, PICTURE, runner } from './runner';

const analyse = (frames: PoseFrame[]) => analyseGait(frames, { ...PICTURE, heightCm: 178 });
/** Each picture for so many frames, at another frame rate; the networks see it a little otherwise each time. */
function shown(pictures: PoseFrame[], times: (picture: number) => number, fps: number): PoseFrame[] {
  const by = noise(5), shake = (v: number) => v + 0.3 * by();
  return pictures.flatMap((p, i) => Array.from({ length: times(i) }, () => p)).map((p, index) =>
    ({ ...p, index, timestampMs: index * 1000 / fps, x: p.x.map(shake), y: p.y.map(shake) }));
}
const LANDING = ['avg_landing_knee_angle', 'avg_landing_ankle_angle', 'avg_tibia_angle', 'avg_overstride_cm', 'avg_knee_angle_at_contact', 'avg_ankle_angle_at_contact'] as const;
const TIMES = ['cadence_spm', 'avg_ground_contact_ms', 'avg_flight_time_ms'] as const;
function alike(a: RunMetrics, b: RunMetrics, keys: readonly (keyof RunMetrics)[], by: number) {
  for (const k of keys) assert.ok(Math.abs(a[k] as number - (b[k] as number)) <= by, `${k} ${a[k]}, wanted ${b[k]} ± ${by}`);
}

for (const facing of [1, -1] as const) test(`a film that shows each picture twice is measured as if it showed it once, facing ${facing}`, () => {
  const once = runner({ fps: 30, bounce: 8, dip: 1, facing }), { run } = analyse(once), twice = analyse(shown(once, () => 2, 60));
  assert.equal(twice.run.effective_fps, 30);
  assert.equal(twice.frames.length, once.length);
  alike(twice.run, run, [...LANDING, ...TIMES], 1.5);
});

test('a film slowed down by showing each picture eight times lands where the foot does', () => {
  const pictures = runner({ fps: 25, bounce: 8, dip: 1 }), slow = analyse(shown(pictures, () => 8, 60)).run;
  alike(slow, analyse(pictures).run, LANDING, 1.5);
  assert.equal(slow.cadence_spm, null);
});

test('one picture in five that is shown again, as in a film brought from 24 to 30 frames per second, changes little', () => {
  const pictures = runner({ fps: 24, seconds: 8, bounce: 8, dip: 1 });
  alike(analyse(shown(pictures, i => i % 4 === 3 ? 2 : 1, 30)).run, analyse(pictures).run, ['cadence_spm', ...LANDING], 3);
});

test('no frame is left out of real slow motion, or while somebody stands', () => {
  const by = noise(6), shake = (f: PoseFrame) => ({ ...f, x: f.x.map(v => v + 0.3 * by()), y: f.y.map(v => v + 0.3 * by()) });
  const filmed = runner({ fps: 240, seconds: 2, bounce: 8 }).map(f => shake({ ...f, timestampMs: f.index * 1000 / 30 }));
  assert.equal(analyse(filmed).frames.length, filmed.length);
  const [stands] = runner({ fps: 30 }), standing = Array.from({ length: 90 }, (_, index) => shake({ ...stands, index, timestampMs: index * 1000 / 30 }));
  assert.equal(analyse(standing).frames.length, standing.length);
});
