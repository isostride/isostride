/** A score by the runner's own ranges and weights has to agree with itself as the usual one does. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { analyseGait, AREAS, evaluate, type FrameMetrics, JUDGED, type JudgedKey, parseScore, type RunMetrics, SCORE_FIELDS, type ScoreOwn, technique, wrongScore } from '@isostride/core/motion';
import { RANGES } from './ranges';
import { poses, SIZE } from './run';

const nothing = analyseGait([], { heightCm: null, ...SIZE }).run;
const frames = (sway = 0) => Array.from({ length: 20 }, (_, i) => ({ trunk_lean_angle: 8 + (i % 2 ? sway : -sway) }) as FrameMetrics);
const said = (run: Partial<RunMetrics>, own: ScoreOwn = {}, f: FrameMetrics[] = []) => {
  const e = evaluate({ ...nothing, leg_length_cm: 84, ...run }, f, own);
  return { ...e, praise: e.strengths.join('\n'), advice: e.improvements.join('\n'), rows: e.categories.flatMap(c => c.rows) };
};

/** A run that has only this metric, at this value. */
const WITH: Record<Exclude<JudgedKey, 'sway'>, (v: number) => Partial<RunMetrics>> = {
  contact: v => ({ avg_ground_contact_ms: v }), elasticity: v => ({ avg_ground_contact_ms: 200, avg_flight_time_ms: 200 * v }), duty: v => ({ duty_factor: v }), lean: v => ({ avg_trunk_lean: v }),
  cadence: v => ({ cadence_spm: v }), bounce: v => ({ vertical_oscillation_cm: v }), reach: v => ({ stride_length_cm: 84 * v }), kneeStance: v => ({ avg_knee_angle_at_contact: v }),
  ankleStance: v => ({ avg_ankle_angle_at_contact: v }), kneeLanding: v => ({ avg_landing_knee_angle: v }), ankleLanding: v => ({ avg_landing_ankle_angle: v }), shin: v => ({ avg_tibia_angle: v }),
  ahead: v => ({ avg_overstride_cm: v }), kneeBend: v => ({ knee_flexion_range: v }), arms: v => ({ avg_arm_swing: v }), trunkTurn: v => ({ avg_trunk_rotation_range: v }), hipTurn: v => ({ avg_hip_rotation_range: v }),
  thighs: v => ({ avg_thigh_separation: v }), thighRange: v => ({ thigh_separation_range: v }), drop: v => ({ avg_pelvic_drop: v }), kneeSides: v => ({ symmetry_knee: v }), ankleSides: v => ({ symmetry_ankle: v }),
  hipSides: v => ({ symmetry_hip: v }), stepSides: v => ({ symmetry_step_length: v }),
};
const points = (key: keyof typeof WITH, v: number, own: ScoreOwn = {}) => said(WITH[key](v), own).rows.find(r => r.label === JUDGED[key].label)!.score;
/** Every range narrower by a fifth at both ends, or wider. */
const all = (by: number): ScoreOwn => Object.fromEntries(Object.entries(JUDGED).flatMap(([k, { good: [from, to], limits: [least] }]) => {
  const d = by * (to - (from ?? 0));
  return from === null ? [[`${k}.to`, to === 0 ? Math.max(0, by * -5) : to - d]] : [[`${k}.from`, Math.max(least, from + d)], [`${k}.to`, to - d]];
}));

test('nothing set, the score, the words and the advice are as they always were', () => {
  const { run, frames: seen } = analyseGait(poses(), { ...SIZE, heightCm: 178, view: 'side' });
  const usual = Object.fromEntries(SCORE_FIELDS.map(f => [f.key, f.usual]));
  assert.deepEqual(parseScore(usual), {});
  assert.deepEqual(evaluate(run, seen, parseScore(usual)), evaluate(run, seen));
  // Set to the same numbers, they come to the same points too
  const { categories, overall_score } = evaluate(run, seen, usual), before = evaluate(run, seen);
  assert.equal(overall_score, before.overall_score);
  assert.deepEqual(categories.map(c => [c.score, c.weight]), before.categories.map(c => [c.score, c.weight]));
});

for (const key of Object.keys(WITH) as (keyof typeof WITH)[]) {
  test(`the runner's own range gets the points: ${JUDGED[key].label}`, () => {
    const [from, to] = JUDGED[key].good, step = (to - (from ?? 0)) / 8;
    const own: ScoreOwn = { ...(from !== null && { [`${key}.from`]: from + step }), [`${key}.to`]: to + 2 * step };
    assert.deepEqual(wrongScore(own), []);
    const [start, end] = [from === null ? null : from + step, to + 2 * step];
    for (const v of [start ?? end / 2, (start ?? 0) / 2 + end / 2, end]) assert.ok(points(key, v, own) > 100 - 1e-6, `${v}: ${points(key, v, own)}`);
    // Beyond it the points fall as fast as beyond the usual one
    for (const away of [step / 2, step]) {
      assert.ok(Math.abs(points(key, end + away, own) - points(key, to + away)) < 1e-6);
      if (start !== null) assert.ok(Math.abs(points(key, start - away, own) - points(key, from! - away)) < 1e-6);
    }
    assert.ok(points(key, end + step, own) < 100);
  });
}

test('with other ranges too the words agree with the points, and nothing is praised and blamed at once', () => {
  const untold = new Set<string>();
  for (const own of [all(0.2), all(-0.3), { 'cadence.from': 185, 'cadence.to': 200, 'lean.from': 0, 'lean.to': 4, 'strike.heel': 90, 'strike.mixed': 80 }]) {
    assert.deepEqual(wrongScore(own), []);
    for (const [key, [from, to, step]] of Object.entries(RANGES)) for (let v = from; v <= to; v += step * 2) {
      const { rows, praise, advice, strengths, improvements } = said({ foot_strike_pattern: v % 2 ? 'Heel strike' : 'Mixed', [key]: v }, own, frames(v % 9));
      for (const row of rows) if (/^[✓↑↓]/.test(row.note)) assert.equal(row.score >= 75, row.note.startsWith('✓'), `${key} ${v}: ${row.label} has ${row.score} points and "${row.note}"`);
      assert.ok(!(/cillation/.test(praise) && /cillation/.test(advice)) && !(/lean/.test(praise) && /lean/i.test(advice)) && !(/adence/.test(praise) && /adence/.test(advice)), `${key} ${v}`);
      for (const text of [...rows.map(r => r.note), ...strengths, ...improvements]) if (technique(text, 'pl') === text) untold.add(text);
    }
  }
  assert.deepEqual([...untold], []);   // each has its Polish, with the numbers of the range
});

test('a text names the range that was set', () => {
  const own = { 'cadence.from': 180, 'cadence.to': 192.5 };
  assert.doesNotMatch(said({ cadence_spm: 177 }, own).praise, /adence/);
  assert.match(said({ cadence_spm: 177 }, own).rows[0].note, /aim for 180–192\.5 spm/);
  assert.match(said({ cadence_spm: 170 }, own).advice, /Cadence 170 spm — gradually increase toward 180–192\.5 spm/);
  assert.equal(technique('Cadence 170 spm — gradually increase toward 180–192.5 spm', 'pl'), 'Kadencja 170 kroków/min – zwiększaj ją stopniowo do 180–192.5');
  assert.match(said({ cadence_spm: 160 }).advice, /toward 170–180 spm/);
  assert.match(said({ avg_trunk_lean: 1 }, { 'lean.from': 6, 'lean.to': 16 }).advice, /~11°/);
});

test('an area that counts nothing is out of the score and out of the advice', () => {
  const run = { cadence_spm: 150, avg_trunk_lean: 8, symmetry_knee: 1 };
  assert.match(said(run).advice, /adence/);
  const without = said(run, { 'weight.Cadence': 0 });
  assert.doesNotMatch(`${without.advice}${without.praise}`, /adence|spm/);
  assert.equal(without.overall_score, 100);
  // All that was measured left out: no score, and not one of nothing
  assert.equal(said({ cadence_spm: 176 }, { 'weight.Cadence': 0 }).overall_score, null);
  // Twice as much for one of two pulls the mean to it
  const two = { cadence_spm: 148, symmetry_knee: 1 };
  assert.ok(Math.abs(said(two, { 'weight.Cadence': 3 }).overall_score! - 100 * 1.5 / 4.5) < 0.1);
  assert.deepEqual(wrongScore(Object.fromEntries(Object.keys(AREAS).map(a => [`weight.${a}`, 0]))).length, 9);
});

test('who counts a landing on the heel as good is not told to change it', () => {
  const run = { foot_strike_pattern: 'Heel strike' };
  assert.match(said(run).advice, /heel lands first/);
  const good = said(run, { 'strike.heel': 100 });
  assert.deepEqual([good.rows[0].score, good.rows[0].note], [100, '✓ a landing you count as good']);
  assert.doesNotMatch(good.advice, /heel/);
});
