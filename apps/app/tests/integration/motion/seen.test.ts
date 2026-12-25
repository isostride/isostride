/** What is not seen is not guessed: contacts and joints that are hidden for longer than a frame count for nothing. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type PoseFrame, analyseGait } from '@isostride/core/motion';
import { PICTURE, runner } from './runner';

const analyse = (frames: PoseFrame[]) => analyseGait(frames, { ...PICTURE, heightCm: 178, view: 'side', side: 'left' }).run;
const RUN = { stance: 0.32, ahead: 15, behind: -45, bounce: 8, dip: 2, spm: 180 };
const ALL = Array.from({ length: 23 }, (_, k) => k);
/** Joints not seen in so many frames from the one after each landing of the left foot but the first. */
const hidden = (fps: number, joints: number[], from: number, count: number) => runner({ ...RUN, fps, seconds: 5 }).map((f, i) => {
  const stride = fps * 2 / 3, at = ((i - from) % stride + stride) % stride;
  return i > stride && at < count ? { ...f, score: f.score.map((s, k) => joints.includes(k) ? 0.1 : s) } : f;
});
const near = (actual: number | null, wanted: number | null, by: number, what: string) =>
  assert.ok(actual === null || Math.abs(actual - wanted!) <= by, `${what}: ${actual}, wanted ${wanted} ± ${by} or nothing`);

test('a contact in which the runner is out of sight is not guessed from the frames before and after', () => {
  for (const fps of [24, 30]) for (const [from, count] of [[-2, 3], [1, 3], [0, 5], [1, 5], [-4, 5], [-3, 6]]) {
    const seen = analyse(hidden(fps, ALL, 0, 0)), run = analyse(hidden(fps, ALL, from, count)), what = `${fps} fps, ${count} frames from ${from}`;
    near(run.avg_knee_angle_at_contact, seen.avg_knee_angle_at_contact, 1, `knee in mid-stance, ${what}`);
    near(run.avg_landing_knee_angle, seen.avg_landing_knee_angle, 5, `knee at landing, ${what}`);
    near(run.avg_overstride_cm, seen.avg_overstride_cm, 3, `foot ahead, ${what}`);
    near(run.avg_ground_contact_ms, seen.avg_ground_contact_ms, 20, `time on the ground, ${what}`);
  }
});

test('a joint that is hidden for one frame is read from those around it, not from the next one alone', () => {
  for (const fps of [24, 30]) for (const joint of [13, 15]) for (const from of [-1, 0, 1, 2, 3]) {
    const seen = analyse(hidden(fps, [], 0, 0)), run = analyse(hidden(fps, [joint], from, 1)), what = `${fps} fps, joint ${joint} in frame ${from}`;
    near(run.avg_knee_angle_at_contact, seen.avg_knee_angle_at_contact, 2, `knee in mid-stance, ${what}`);
    near(run.avg_landing_knee_angle, seen.avg_landing_knee_angle, 6, `knee at landing, ${what}`);
  }
});

test('no time on the ground is taken from a contact that the film cuts off', () => {
  const film = runner({ ...RUN, fps: 30, seconds: 3 }), whole = analyse(film).avg_ground_contact_ms;
  for (const frames of [12, 20, 25, 40]) for (let from = 20; from < 40; from++)
    near(analyse(film.slice(from, from + frames)).avg_ground_contact_ms, whole, 25, `${frames} frames from ${from}`);
});

test('without the shoulders the legs are measured all the same, and without the hips no reach of the foot is given', () => {
  const film = runner({ ...RUN, fps: 30, seconds: 5 }), without = (...joints: number[]) => analyse(film.map(f => ({ ...f, score: f.score.map((s, k) => joints.includes(k) ? 0.1 : s) })));
  const seen = analyse(film), legs = without(5, 6), none = without(11, 12);
  assert.ok(legs.avg_knee_angle_at_contact !== null && Math.abs(legs.avg_knee_angle_at_contact - seen.avg_knee_angle_at_contact!) < 1, `${legs.avg_knee_angle_at_contact}`);
  assert.ok(legs.stride_length_cm !== null && Math.abs(legs.stride_length_cm - seen.stride_length_cm!) < 2, `${legs.stride_length_cm}`);
  assert.equal(none.stride_length_cm, null);
});

test('a foot hidden from one contact to the next stands in neither for longer, also when it is lowest right beside the hidden part', () => {
  const stride = 120_000 / RUN.spm, contact = RUN.stance * stride;
  for (const fps of [25, 30, 60]) for (const n of [2, 3, 4]) for (const deeper of ['before', 'after']) {
    const from = n * stride + contact - 40, to = (n + 1) * stride + 40;
    const poses = runner({ ...RUN, fps, seconds: 5 }).map(f => {
      const t = f.timestampMs, low = deeper === 'before' ? t <= from && t > from - 60 : t >= to && t < to + 60;
      return t > from && t < to ? { ...f, score: f.score.map((s, k) => k === 17 || k === 19 ? 0.1 : s) }
        : low ? { ...f, y: f.y.map((y, k) => k === 17 || k === 19 ? y + 5 : y) } : f;
    });
    const { frames, run } = analyseGait(poses, { ...PICTURE, heightCm: 178, view: 'side', side: 'left' });
    const own = run.landing_events.filter(([, tag]) => tag === 'L' || tag === 'TL');
    own.forEach(([at, tag], i) => {
      if (tag !== 'L' || own[i + 1]?.[1] !== 'TL') return;
      const ms = frames[own[i + 1][0]].timestamp_ms - frames[at].timestamp_ms;
      assert.ok(ms < contact + 90, `${fps} fps, hidden after contact ${n}, lowest ${deeper}: on the ground for ${ms} ms, wanted ${contact}`);
    });
  }
});
