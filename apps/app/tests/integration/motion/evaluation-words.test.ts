/** Every text the evaluation can give has a Polish version (its own dictionary: core/motion/words-pl.ts). */
import assert from 'node:assert/strict';
import { beforeAll, test } from 'vitest';
import { loadLocale, setLocale, t } from '@isostride/core/i18n';
import { analyseGait, evaluate, type FrameMetrics, type RunMetrics, technique } from '@isostride/core/motion';
import { slowMotion, whyPartial } from '@/app/motion/words';
import { RANGES } from './ranges';
import { poses, SIZE } from './run';

beforeAll(() => loadLocale('pl'));

test('the evaluation can be read in Polish', () => {
  const { run } = analyseGait(poses(), { ...SIZE, heightCm: 178 });
  const texts = new Set<string>();
  const collect = (r: RunMetrics, lean = 1) => {
    const frames = Array.from({ length: 20 }, (_, i) => ({ trunk_lean_angle: 8 + (i % 2 ? lean : -lean) }) as FrameMetrics);
    const e = evaluate(r, frames);
    for (const s of [e.running_style_en, ...e.strengths, ...e.improvements]) texts.add(s);
    for (const c of e.categories) { texts.add(c.name_en); for (const row of c.rows) { texts.add(row.label); texts.add(row.note); } }
  };
  const nothing = Object.fromEntries(Object.keys(run).map(k => [k, k in RANGES ? null : run[k as keyof RunMetrics]])) as RunMetrics;
  collect(nothing);
  const base = { ...run, leg_length_cm: 84, avg_ground_contact_ms: 250 };
  for (const view of ['side', 'front', 'rear'] as const) for (const strike of ['Forefoot / Midfoot 🌿', 'Midfoot', 'Mixed', 'Heel strike ⚠️']) {
    texts.add(strike); texts.add(strike.split(' ')[0]);
    collect({ ...base, camera_view: view, foot_strike_pattern: strike });
  }
  for (const sway of [1, 3, 5, 8]) collect(base, sway);
  for (const [key, [from, to, step]] of Object.entries(RANGES))
    for (let v = from; v <= to; v += step) { collect({ ...base, [key]: v }); collect({ ...nothing, [key]: v }); }

  assert.ok(texts.size > 130, `only ${texts.size} texts met`);
  const missing = [...texts].filter(s => technique(s, 'pl') === s);
  assert.deepEqual(missing, []);
  assert.equal(technique('Cadence 186 spm — within optimal natural running range', 'pl'), 'Kadencja 186 kroków/min – w dobrym zakresie');
  assert.equal(technique('Cadence', 'en'), 'Cadence');
});

test('what is said of slow motion is wholly in the language of the page, with the same times', () => {
  const all = [[0, 9]] as RunMetrics['slow_motion'], notes = new Set<string>();
  try {
    for (const slow_motion of [all, [[1, 3]], [[1, 3], [5, 7]], [[1, 2], [3, 4], [6, 7.25]]] as RunMetrics['slow_motion'][])
      for (const camera_view of ['side', 'rear'] as const) for (const cadence_spm of [null, 176]) for (const [avg_ground_contact_ms, avg_flight_time_ms] of [[null, null], [220, null], [220, 120]]) {
        const run = { slow_motion, camera_view, cadence_spm, avg_ground_contact_ms, avg_flight_time_ms, analysis_duration_s: 9, step_count: 9 };
        const [english, polish] = (['en', 'pl'] as const).map(language => { setLocale(language); return [slowMotion(run)!, ...whyPartial(run).map(text => t(text))].join('\n'); });
        assert.match(english, /slow motion/);
        assert.match(polish, /zwolnionym tempie/);
        assert.doesNotMatch(polish, /\b(the|and|from|slow|motion|video|cadence|score)\b|[{}]/i);
        const times = (s: string) => s.match(/\d+:\d\d\.\d/g) ?? [];
        assert.equal(times(english).length, slow_motion === all ? 0 : 2 * slow_motion.length);
        assert.deepEqual(times(polish.replace(/(:\d\d),/g, '$1.')), times(english));
        notes.add(polish.replace(/ od \d.*?\d\./, ' …'));
      }
  } finally {
    setLocale('en');
  }
  assert.ok(notes.size >= 12, [...notes].join('\n\n'));
});
