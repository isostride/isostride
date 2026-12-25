/** What the page says of a run has to agree with itself and with the numbers. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type RunMetrics, analyseGait, evaluate, hiddenBySlowMotion } from '@isostride/core/motion';
import { number } from '@isostride/core/i18n';
import { RANGES } from './ranges';
import { SIZE } from './run';

const nothing = analyseGait([], { heightCm: null, ...SIZE }).run;
const said = (run: Partial<RunMetrics>) => {
  const e = evaluate({ ...nothing, leg_length_cm: 84, ...run }, []);
  return { ...e, praise: e.strengths.join('\n'), advice: e.improvements.join('\n'), rows: e.categories.flatMap(c => c.rows) };
};
/** Each metric on its own over all it can be, and with the others of a good run. */
const good: Partial<RunMetrics> = { cadence_spm: 176, avg_ground_contact_ms: 220, avg_flight_time_ms: 120, duty_factor: 0.32, vertical_oscillation_cm: 7,
  stride_length_cm: 90, avg_trunk_lean: 8, avg_overstride_cm: 4, avg_tibia_angle: 8, avg_landing_knee_angle: 160, avg_landing_ankle_angle: 110, knee_flexion_range: 25, avg_arm_swing: 60 };
function* runs() {
  for (const [key, [from, to, step]] of Object.entries(RANGES))
    for (let v = from; v <= to; v += step) for (const others of [{}, good]) yield { [key]: v, name: `${key} ${v}`, run: { ...others, [key]: v } };
}

test('advice is for the side on which the value is off', () => {
  assert.doesNotMatch(said({ cadence_spm: 196 }).advice, /increase/i);
  assert.match(said({ cadence_spm: 196 }).advice, /more than needed/);
  assert.match(said({ cadence_spm: 158 }).advice, /increase/);
  const sprint = said({ avg_ground_contact_ms: 100, avg_flight_time_ms: 220, duty_factor: 0.16 });
  assert.doesNotMatch(sprint.advice, /prolonged/i);
  assert.match(sprint.advice, /Very short/);
  assert.match(said({ avg_ground_contact_ms: 400 }).advice, /Prolonged/);
  assert.match(said({ avg_trunk_lean: 20 }).advice, /too far forward/);
  assert.doesNotMatch(said({ avg_trunk_lean: 1 }).advice, /too far forward/);
  assert.match(said({ avg_arm_swing: 15 }).advice, /hardly swing/);
  assert.match(said({ avg_arm_swing: 125 }).advice, /swing far/);
  // Bouncing is not what is wrong with a short step
  assert.doesNotMatch(said({ ...good, vertical_oscillation_cm: 5, stride_length_cm: 40 }).advice, /cillation/);
});

test('nothing is praised and blamed at once', () => {
  for (const { name, run } of runs()) {
    const { praise, advice, rows, categories, strengths, improvements } = said(run);
    for (const row of rows) if (/^[✓↑↓]/.test(row.note)) assert.equal(row.score >= 75, row.note.startsWith('✓'), `${name}: ${row.label} has ${row.score} points and "${row.note}"`);
    assert.ok(!(/cillation/.test(praise) && /cillation/.test(advice)), `${name}: up and down`);
    assert.ok(!(/lean/.test(praise) && /lean/i.test(advice)), `${name}: lean`);
    assert.ok(!(/Cadence|cadence/.test(praise) && /adence/.test(advice)), `${name}: cadence`);
    if (/landing mechanics/i.test(praise)) for (const row of categories.find(c => c.name_en === 'Landing Mechanics')!.rows)
      assert.ok(row.score >= 75, `${name}: landing praised with "${row.note}"`);
    assert.equal(new Set([...strengths, ...improvements]).size, strengths.length + improvements.length);
  }
});

test('what lies in the range of all the points is not faulted, and what is outside it is not said to be within', () => {
  for (const run of [{ avg_thigh_separation: 30 }, { avg_thigh_separation: 35 }, { knee_flexion_range: 15 }, { avg_trunk_lean: 5 }, { avg_ground_contact_ms: 250, avg_flight_time_ms: 60 }]) {
    const { rows } = said(run), row = rows.at(-1)!;
    assert.deepEqual([row.score, row.note[0]], [100, '✓'], `${JSON.stringify(run)}: ${row.note}`);
  }
  assert.match(said({ cadence_spm: 170 }).praise, /within/);
  for (const cadence_spm of [165, 168, 169, 188]) assert.doesNotMatch(said({ cadence_spm }).praise, /adence/);
  for (const avg_trunk_lean of [4.5, 13]) assert.doesNotMatch(said({ avg_trunk_lean }).praise, /lean/);
  // The number told is the one judged
  assert.match(said({ cadence_spm: 169.7 }).rows[0].note, /^✓/);
  assert.match(said({ avg_trunk_lean: 4.97 }).rows[0].note, /^✓/);
});

test('nothing measured that counts gives no score', () => {
  const none = said({});
  assert.deepEqual([none.overall_score, none.grade], [null, '']);
});

test('who lands on the heel is no midfoot striker', () => {
  for (const foot_strike_pattern of ['Heel strike ⚠️', 'Mixed']) for (const cadence_spm of [150, 165, 186]) for (const avg_ground_contact_ms of [180, 300, 400])
    for (const avg_trunk_lean of [2, 8]) for (const duty_factor of [0.3, 0.55])
      assert.doesNotMatch(said({ foot_strike_pattern, cadence_spm, avg_ground_contact_ms, avg_trunk_lean, duty_factor, avg_knee_angle_at_contact: 140 }).running_style_en, /Midfoot|Natural/);
  assert.match(said({ foot_strike_pattern: 'Midfoot', cadence_spm: 165, avg_ground_contact_ms: 300, duty_factor: 0.5 }).running_style_en, /Midfoot|Mixed|Natural/);
});

test('a mixed landing is told as one, and is no midfoot', () => {
  const mixed = said({ foot_strike_pattern: 'Mixed' });
  assert.match(mixed.advice, /on the heel/);
  assert.ok(mixed.rows[0].score < 75);
});

test('a number is rounded alike in the score in detail and beside it', () => {
  const value = (run: Partial<RunMetrics>) => said(run).rows[0].value.replace(/[^\d.-]/g, '');
  for (const ms of [176.5, 200.5, 201.5]) assert.equal(value({ avg_ground_contact_ms: ms }), number(ms, 0));
  for (const spm of [172.5, 173.5]) assert.equal(value({ cadence_spm: spm }), number(spm, 0));
  for (const duty of [0.325, 0.335, 0.345, 0.355]) assert.equal(value({ duty_factor: duty }), number(duty, 2));
  for (const cm of [-0.04, 0.25, 6.35]) assert.equal(value({ avg_overstride_cm: cm }), number(cm, 1));
});

test('what slow motion hides counts for nothing: neither for the score nor in words', () => {
  const rhythm = ['cadence_spm', 'avg_ground_contact_ms', 'avg_flight_time_ms', 'duty_factor'] as const;
  const whole = { ...good, foot_strike_pattern: 'Midfoot', avg_knee_angle_at_contact: 140, symmetry_knee: 2 }, hidden = { ...whole, ...Object.fromEntries(rhythm.map(k => [k, null])) };
  for (const others of [{}, { vertical_oscillation_cm: 14, avg_trunk_lean: 1, avg_arm_swing: 15 }]) {
    const full = said({ ...whole, ...others }), rest = said({ ...hidden, ...others });
    assert.match(full.running_style_en, /Natural/);
    assert.equal(rest.running_style_en, 'Unclassified');   // which votes on the rhythm most of all
    const left = full.categories.filter(c => !['Spring Mechanics', 'Cadence'].includes(c.name_en)), total = (of: (c: typeof left[number]) => number) => left.reduce((n, c) => n + of(c), 0);
    assert.deepEqual(rest.categories.filter(c => c.weight > 0), left.filter(c => c.weight > 0));
    assert.ok(Math.abs(rest.overall_score! - total(c => c.score * c.weight) / total(c => c.weight)) < 0.1, `${rest.overall_score}`);
    assert.doesNotMatch(`${rest.praise}\n${rest.advice}`, /adence|contact —|spring loading|spm/);
  }
});

test('the score is of a part when slow motion hides the cadence or the time of contact, and only then', () => {
  const hidden = (run: Partial<RunMetrics>) => hiddenBySlowMotion({ ...nothing, slow_motion: [[1, 5]], step_count: 8, cadence_spm: 176, avg_ground_contact_ms: 220, ...run });
  assert.deepEqual([hidden({}), hidden({ cadence_spm: null }), hidden({ avg_ground_contact_ms: null })], [false, true, true]);
  // From behind the contact is never timed
  assert.deepEqual([hidden({ avg_ground_contact_ms: null, camera_view: 'rear' }), hidden({ cadence_spm: null, camera_view: 'rear' })], [false, true]);
  assert.deepEqual([hidden({ cadence_spm: null, slow_motion: [] }), hidden({ cadence_spm: null, step_count: 1 }), hiddenBySlowMotion({ cadence_spm: null })], [false, false, false]);
});

test('a foot that lands ahead of the hips as in good runners is no fault, far ahead it is', () => {
  const landing = (cm: number, degrees: number) => {
    const run = said({ ...good, avg_overstride_cm: cm, avg_tibia_angle: degrees });
    return { ...run, rows: run.rows.filter(r => r.label === 'Foot ahead of the hips' || r.label === 'Tibia angle @ contact') };
  };
  for (const [cm, degrees] of [[-5, 10], [15, -3], [25, -8], [30, -10]]) {
    const { rows, advice } = landing(cm, degrees);
    assert.deepEqual(rows.map(r => [r.score, r.note[0]]), [[100, '✓'], [100, '✓']], `${cm} cm, ${degrees}°`);
    assert.doesNotMatch(advice, /ahead/);
  }
  const { rows, advice } = landing(45, -20);
  assert.deepEqual(rows.map(r => [r.score, r.note[0]]), [[0, '↑'], [0, '↑']]);
  assert.match(advice, /far ahead of the body/);
});
