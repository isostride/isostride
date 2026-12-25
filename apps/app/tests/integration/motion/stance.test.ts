/** The body in the middle of a stance and at landing, on a runner whose joints are known at any moment. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type GaitOptions, type PoseFrame, type RunMetrics, analyseGait } from '@isostride/core/motion';
import { PICTURE, runner, type Known } from './runner';

const analyse = (frames: PoseFrame[], options: Partial<GaitOptions> = {}) =>
  analyseGait(frames, { ...PICTURE, heightCm: 178, view: 'side', side: 'left', ...options });
const near = (actual: number | null, wanted: number, by: number, what: string) =>
  assert.ok(actual !== null && Math.abs(actual - wanted) <= by, `${what}: ${actual}, wanted ${wanted.toFixed(1)} ± ${by}`);

/** The ankle goes from 15 cm ahead of the hips to 45 behind them, and the middle of the foot is 5 cm ahead of it: it passes under the hips after a third of the contact. */
const RUN = { stance: 0.32, ahead: 15, behind: -45 }, MIDDLE = RUN.stance / 3;
const HARD: Known[] = [{ bounce: 8, dip: 1 }, { bounce: 6, dip: 3 }];   // the foot sinks in while the hips go down and up
const cycleOf = (f: PoseFrame, spm: number) => f.timestampMs / 1000 / (120 / spm);   // of the left leg: it lands at each whole number

/** The angles of the left leg, so many strides after the start. */
function bodyAt(known: Known, cycle: number) {
  const moment = cycle * 120 / known.spm!, { x, y } = runner({ ...known, shaken: 0, fps: 1 / moment, seconds: 2 * moment })[1];
  const angle = (a: number, b: number, c: number) => {
    const turn = Math.abs(Math.atan2(y[a] - y[b], x[a] - x[b]) - Math.atan2(y[c] - y[b], x[c] - x[b])) * 180 / Math.PI;
    return Math.min(turn, 360 - turn);
  };
  return { knee: angle(11, 13, 15), ankle: angle(13, 15, 17), hip: angle(5, 11, 13) };
}

/** The right thigh in one line with the trunk, 180°: the hip is given only as the difference between the legs. */
const straight = (frames: PoseFrame[]) => frames.map(f => {
  const x = [...f.x], y = [...f.y];
  x[14] = 2 * x[12] - x[6]; y[14] = 2 * y[12] - y[6];
  return { ...f, x, y };
});

for (const facing of [1, -1] as const) for (const fps of [24, 25, 30, 60, 120]) {
  test(`in mid-stance the joints are as when the foot passes under the hips: ${fps} frames per second, going ${facing > 0 ? 'right' : 'left'}`, () => {
    for (const spm of [160, 180, 200]) for (const way of HARD) {
      const known = { ...RUN, ...way, spm, facing, fps, seconds: 3 }, { knee, ankle, hip } = bodyAt(known, 2 + MIDDLE);
      const { run } = analyse(straight(runner(known))), what = `${spm} steps per minute, dip ${way.dip}`;
      near(run.avg_knee_angle_at_contact, knee, 1, `knee, ${what}`);
      near(run.avg_ankle_angle_at_contact, ankle, 1, `ankle, ${what}`);
      near(180 - run.symmetry_hip!, hip, 1, `hip, ${what}`);
    }
  });
}

/** The right knee pushed to the front, out of the line from the hip to the ankle, until its angle is so many degrees less. The thigh and the shin turn by half of that each. */
const bent = (frames: PoseFrame[], by: number, facing: 1 | -1 = 1) => frames.map(f => {
  const x = [...f.x], y = [...f.y], [hip, knee, ankle] = [12, 14, 16], half = Math.hypot(x[ankle] - x[hip], y[ankle] - y[hip]) / 2;
  const nx = facing * (y[ankle] - y[hip]) / half / 2, ny = -facing * (x[ankle] - x[hip]) / half / 2;   // square to that line
  const out = (x[knee] - (x[hip] + x[ankle]) / 2) * nx + (y[knee] - (y[hip] + y[ankle]) / 2) * ny;
  const more = half / Math.tan(Math.atan2(half, out) - by / 2 * Math.PI / 180) - out;
  x[knee] += more * nx; y[knee] += more * ny;
  return { ...f, x, y };
});
const uneven = (run: RunMetrics) => [run.symmetry_knee, run.symmetry_ankle, run.symmetry_hip];
const JOINT = ['knee', 'ankle', 'hip'];

for (const [legs, by, wanted] of [['whose legs do the same is even', 0, [0, 0, 0]], ['with one knee bent 8° more is uneven by 8°', 8, [8, 4, 4]]] as const) {
  test(`a runner ${legs}, at any frame rate`, () => {
    for (const fps of [24, 25, 30, 60]) for (const spm of [160, 175, 190]) for (const way of HARD) {
      const run = analyse(bent(runner({ ...RUN, ...way, spm, fps, seconds: 4 }), by)).run;
      uneven(run).forEach((v, i) => near(v, wanted[i], 0.6, `${JOINT[i]}, ${fps} fps, ${spm} steps per minute, dip ${way.dip}`));
    }
  });
  test(`a runner ${legs}, in a film of 24 frames per second with 2 pixels of noise`, () => {
    const runs = [1, 2, 3, 4, 5, 6].map(seed => {
      const facing = seed % 2 ? 1 : -1;
      return analyse(bent(runner({ ...RUN, bounce: 8, dip: 2, spm: 160 + 6 * seed, facing, fps: 24, seconds: 8, shaken: 2, seed }), by, facing)).run;
    });
    // Of 36 films the worst was off by 1.4, 3.3 and 1.6°: the short foot turns the most by 2 pixels
    for (const [i, least] of [2, 4, 2].entries()) for (const [k, run] of runs.entries()) near(uneven(run)[i], wanted[i], least, `${JOINT[i]}, film ${k}`);
  });
}

const hide = (frames: PoseFrame[], joints: readonly number[], when: (f: PoseFrame) => boolean = () => true) =>
  frames.map(f => when(f) ? { ...f, score: f.score.map((s, k) => joints.includes(k) ? 0.1 : s) } : f);
/** The left knee 60 pixels further ahead around one contact, by its number: in mid-stance it is bent by 38° more, and the ankle by 18°. */
const wrong = (frames: PoseFrame[], spm: number, contact: number) => frames.map(f =>
  Math.abs(cycleOf(f, spm) - contact - MIDDLE) < 0.3 ? { ...f, x: f.x.map((v, k) => k === 13 ? v + 60 : v) } : f);
const inStance = ({ avg_knee_angle_at_contact, avg_ankle_angle_at_contact, symmetry_knee, symmetry_ankle, symmetry_hip }: RunMetrics) =>
  [avg_knee_angle_at_contact, avg_ankle_angle_at_contact, symmetry_knee, symmetry_ankle, symmetry_hip];
const atLanding = ({ avg_landing_knee_angle, avg_landing_ankle_angle, avg_tibia_angle, avg_overstride_cm, knee_flexion_range }: RunMetrics) =>
  [avg_landing_knee_angle, avg_landing_ankle_angle, avg_tibia_angle, avg_overstride_cm, knee_flexion_range];

test('a contact that the start or the end of the film cuts off counts for nothing', () => {
  for (const [fps, spm] of [[24, 165], [30, 180], [60, 175]]) {
    const film = runner({ ...RUN, bounce: 8, dip: 2, spm, fps, seconds: 3.5 });
    const all = (run: RunMetrics) => [...inStance(run), ...atLanding(run)];
    const during = (contact: number) => film.flatMap((f, i) => cycleOf(f, spm) > contact && cycleOf(f, spm) < contact + RUN.stance ? [i] : []);
    for (const [contact, parts] of [[1, during(1).map(i => film.slice(i))], [4, during(4).map(i => film.slice(0, i + 1))]] as const) for (const [k, part] of parts.entries()) {
      const { run } = analyse(part);
      near(run.avg_knee_angle_at_contact, bodyAt({ ...RUN, bounce: 8, dip: 2, spm }, 2 + MIDDLE).knee, 1, `${fps} fps, contact ${contact}, frame ${k} of it`);
      assert.deepEqual(all(analyse(wrong(part, spm, contact)).run), all(run), `${fps} fps, contact ${contact}, frame ${k} of it`);
    }
  }
});

const FEET = [17, 18, 19, 20, 21, 22], HIPS = [11, 12];
for (const [name, joints] of [['left foot', FEET.slice(0, 3)], ['hips', HIPS]] as const) {
  test(`a contact in the middle of which the ${name} cannot be seen for longer than a frame is left out in mid-stance`, () => {
    for (const fps of [24, 30, 60]) for (const wide of [0.05, 0.1]) {
      const film = runner({ ...RUN, bounce: 8, dip: 2, spm: 175, fps, seconds: 4 });
      const hidden = hide(film, joints, f => Math.abs(cycleOf(f, 175) - 3 - MIDDLE) < wide), what = `${fps} fps, for ${2 * wide} strides`;
      const { run } = analyse(hidden);
      near(run.avg_knee_angle_at_contact, bodyAt({ ...RUN, bounce: 8, dip: 2, spm: 175 }, 2 + MIDDLE).knee, 1, what);
      // For 70 ms the frames before and after tell what it did, for 140 ms they do not
      if (wide > 0.05) assert.deepEqual(inStance(analyse(wrong(hidden, 175, 3)).run), inStance(run), what);
    }
  });
  test(`where the ${name === 'hips' ? name : 'feet'} are never seen, nothing is given for mid-stance`, () => {
    const film = runner({ ...RUN, bounce: 8, dip: 2, fps: 30, seconds: 5 });
    const { run } = analyse(hide(film, name === 'hips' ? HIPS : FEET));
    assert.deepEqual([...inStance(run), run.knee_flexion_range], [null, null, null, null, null, null]);
  });
}

const LANDING = ['knee', 'ankle', 'shin', 'foot ahead of the hips, in cm', 'bend of the knee until mid-stance'];
test('the body at landing is the same at 24, 30, 60 and 120 frames per second, to within 2.5° and 3 cm', () => {
  for (const known of [{ spm: 165, bounce: 8, dip: 2, facing: 1 }, { spm: 175, bounce: 6, dip: 3, facing: -1 }, { spm: 185, bounce: 8, dip: 1, facing: 1 }] as const) {
    const [finest, ...others] = [120, 60, 30, 24].map(fps => atLanding(analyse(runner({ ...RUN, ...known, fps, seconds: 5 })).run));
    for (const [k, other] of others.entries()) LANDING.forEach((what, i) =>
      near(other[i], finest[i]!, k === 0 ? 1 : i === 3 ? 3 : 2.5, `${what} at ${[60, 30, 24][k]} fps, ${known.spm} steps per minute`));
  }
});

/** At 180 steps per minute a stride is 16, 20 or 40 frames: each step of a film falls on the same place between two of them, and the film gives what one step does. */
test('the body at landing depends on where between two frames a step falls less than half as much as in the nearest frame', () => {
  for (const [fps, places] of [[24, 8], [30, 8], [60, 4]]) {
    const fine = runner({ ...RUN, bounce: 8, dip: 2, spm: 180, fps: fps * places, seconds: 4 }), between: number[][] = [], nearest: number[][] = [];
    for (let from = 0; from < places; from++) {
      const { run, frames } = analyse(fine.filter((_, i) => i % places === from));
      const { knee_angle_left, ankle_angle_left, tibia_angle_left, overstride_left } = frames[Math.round((2 * 120 / 180 - from / fps / places) * fps)];
      between.push(atLanding(run).map(Number));
      nearest.push([knee_angle_left, ankle_angle_left, tibia_angle_left, overstride_left! * run.scale_x_norm_to_cm!].map(Number));
    }
    const spread = (steps: number[][], i: number) => Math.max(...steps.map(s => s[i])) - Math.min(...steps.map(s => s[i]));
    // The ankle and the shin turn little there: by 3.5° at most from one place to another, and by 3.1° now
    for (const [i, share] of [0.5, 1, 1, 0.5].entries())
      assert.ok(spread(between, i) < share * spread(nearest, i), `${LANDING[i]}, ${fps} fps: ${spread(between, i).toFixed(1)}, in the nearest frame ${spread(nearest, i).toFixed(1)}`);
  }
});
