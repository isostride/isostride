/**
 * Two real films as a person sees them: when each foot is on the ground, how fast the steps go, and how the leg is bent.
 * test_data/motion/eye.json holds what was read by eye, and the landmarks the app found in the same pictures: from number 18 on, where the runner
 * comes into the picture, of test_scenario_1, and the first 112 of test_scenario_2.
 *
 * `contacts`: the numbers of the pictures, to a tenth, at which the sole first touches the ground and the toe leaves it. Read before the
 * contacts of the app were looked at, on pictures enlarged 2 to 4 times, those of the treadmill moved so that it stands still. Between two
 * pictures the height of the sole over the ground tells, and how fast it comes down or goes up. Read twice, the second time mirrored, in a
 * mixed order and without numbers: the readings differ by 0.05 pictures on average and by 0.2 at most. Another reader saw two of the contacts
 * on the treadmill begin 0.3 to 0.4 pictures earlier and end 0.5 later, so about 17 ms are as near as eyes get.
 *
 * `body`: degrees, of each leg: hip, knee and ankle marked by hand on the pictures around a landing and around the moment the foot passes under
 * the hips, on the road in both contacts of the leg, on the treadmill in one of five. The mean of two readings, the second mirrored and in a
 * mixed order, but, as part of the first, made when the angles of the app were known: less blind than the contacts. The shins differ by 1° on
 * average, the knees by 3 and by 8 at most, as the hip is under the shorts. The shin is below 0 where the ankle is ahead of the knee.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'vitest';
import { REFERENCE } from './reference';
import { type PoseFrame, analyseGait } from '@isostride/core/motion';

const FEET = ['L', 'R'] as const;
interface Film {
  width: number; height: number;
  contacts: Record<'L' | 'R', [landing: number, toeOff: number][]>;
  body: Record<'L' | 'R', { landingKnee: number; landingShin: number; stanceKnee: number }>;
  /** Number and time of a picture, then x, y and the score in hundredths of each of JOINTS. */
  frames: number[][];
}
const JOINTS = [0, 5, 6, 11, 12, 13, 14, 15, 16, 17, 19, 20, 22];
const films: Record<string, Film> = JSON.parse(readFileSync(path.join(REFERENCE, 'eye.json'), 'utf8'));

const poses = ({ frames }: Film) => frames.map(([index, timestampMs, ...values]): PoseFrame => {
  const of = (n: number) => { const all = new Array<number>(23).fill(0); JOINTS.forEach((k, i) => { all[k] = values[3 * i + n]; }); return all; };
  return { index, timestampMs, x: of(0), y: of(1), z: of(2).fill(0), score: of(2).map(v => v / 100) };
});
const analyse = (film: Film, side: 'left' | 'right' | 'auto' = 'auto') => analyseGait(poses(film), { width: film.width, height: film.height, heightCm: 178, side });
/** The time of a place between two pictures. */
const timeOf = ({ frames }: Film, picture: number) => {
  const i = Math.floor(picture) - frames[0][0], [, a] = frames[i], [, b] = frames[Math.min(i + 1, frames.length - 1)];
  return a + (picture % 1) * (b - a);
};
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const close = (off: number[], average: number, worst: number, what: string) => {
  const sizes = off.map(Math.abs), said = `${what} off by ${mean(sizes).toFixed(1)} on average: ${off.map(v => v.toFixed(0)).join(' ')}`;
  assert.ok(mean(sizes) <= average && Math.max(...sizes) <= worst, said);
};

test('each foot lands and leaves the ground when the eye sees it', () => {
  const landings: number[] = [], toeOffs: number[] = [];
  for (const [name, film] of Object.entries(films)) {
    const { run, frames } = analyse(film);
    for (const foot of FEET) {
      const seen = film.contacts[foot], found = (tag: string) => run.landing_events.filter(([, t]) => t === tag).map(([place]) => frames[place].frame_index);
      const within = found(foot).filter(p => p > seen[0][0] - 5 && p < seen.at(-1)![1]);
      assert.equal(within.length, seen.length, `${name}, contacts of ${foot}: ${within}`);
      const off = (tag: string, picture: number) =>
        timeOf(film, found(tag).reduce((a, b) => Math.abs(b - picture) < Math.abs(a - picture) ? b : a)) - timeOf(film, picture);
      for (const [landing, toeOff] of seen) { landings.push(off(foot, landing)); toeOffs.push(off(`T${foot}`, toeOff)); }
    }
  }
  // Now 7 ms on average and 30 at most. The events are whole pictures, 33 ms apart, which alone makes 8
  close(landings, 12, 40, 'landings');
  // Now 25 ms on average and 43 at most, and never early: for the app a foot has left the ground when it is 3 cm above it.
  // The other reader sees them later, so this is no reason to lower the 3 cm
  close(toeOffs, 30, 50, 'toe-offs');
});

for (const [name, longer, spm] of [['test_scenario_1.mp4', 25, 4], ['test_scenario_2.MOV', 45, 1.5]] as const) {
  test(`the time on the ground and the cadence are those the eye counts: ${name}`, () => {
    const film = films[name], { run } = analyse(film), { L, R } = film.contacts;
    // Longer than for the eye by 17 and 38 ms now, as the toe-offs are late
    const contact = mean([...L, ...R].map(([on, off]) => timeOf(film, off) - timeOf(film, on)));
    const more = run.avg_ground_contact_ms! - contact;
    assert.ok(more > -10 && more < longer, `on the ground for ${run.avg_ground_contact_ms} ms, by eye ${contact.toFixed(0)}`);
    // By eye from the first to the last landing and toe-off of each foot. On the road that is one stride, where 0.2 pictures are 2 steps per minute
    const stride = mean([L, R].flatMap(all => [0, 1].map(end => (timeOf(film, all.at(-1)![end]) - timeOf(film, all[0][end])) / (all.length - 1))));
    assert.ok(Math.abs(run.cadence_spm! - 120_000 / stride) <= spm, `cadence ${run.cadence_spm}, by eye ${(120_000 / stride).toFixed(1)}`);
  });
}

test('the leg is bent at landing and in mid-stance as the eye measures it', () => {
  const knees: number[] = [], shins: number[] = [], stances: number[] = [];
  for (const film of Object.values(films)) for (const foot of FEET) {
    const { run } = analyse(film, foot === 'L' ? 'left' : 'right'), { landingKnee, landingShin, stanceKnee } = film.body[foot];
    knees.push(run.avg_landing_knee_angle! - landingKnee);
    shins.push(run.avg_tibia_angle! - landingShin);
    stances.push(run.avg_knee_angle_at_contact! - stanceKnee);
  }
  close(knees, 4, 6, 'knee at landing');
  close(shins, 3.5, 5, 'shin at landing');
  close(stances, 6, 8, 'knee in mid-stance');
});
