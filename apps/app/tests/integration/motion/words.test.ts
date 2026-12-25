/** What the page says of times, problems, slow motion and results that cannot be right. */
import assert from 'node:assert/strict';
import { beforeAll, test } from 'vitest';
import { type PoseFrame, type RunMetrics, analyseGait, framesCsv, measure, report } from '@isostride/core/motion';
import { loadLocale, setLocale } from '@isostride/core/i18n';
import { slowAt } from '@/app/motion/timeline';
import { captions, clock, noSteps, notARun, problemText, slowMotion, whyPartial } from '@/app/motion/words';
import { PICTURE, runner } from './runner';

beforeAll(() => loadLocale('pl'));

function inPolish<T>(say: () => T): T {
  setLocale('pl');
  try {
    return say();
  } finally {
    setLocale('en');
  }
}

const doubtful = (run: Partial<RunMetrics>) => notARun({ cadence_spm: null, vertical_oscillation_cm: null, avg_trunk_lean: null, avg_overstride_cm: null, ...run });

test('results that no run has are told apart', () => {
  const run = (cadence_spm: number | null, vertical_oscillation_cm: number | null) => doubtful({ cadence_spm, vertical_oscillation_cm });
  assert.deepEqual([run(175, 8), run(150, 15), run(null, null)], [false, false, false]);
  assert.deepEqual([run(36, 8), run(175, 600.6), run(73, 56)], [true, true, true]);
  assert.deepEqual([doubtful({ avg_trunk_lean: 20 }), doubtful({ avg_trunk_lean: -97 })], [false, true]);
  assert.deepEqual([doubtful({ avg_overstride_cm: 35 }), doubtful({ avg_overstride_cm: 492.7 }), doubtful({ avg_overstride_cm: -120 })], [false, true, true]);
});

test('a video that lies on its side is doubted, upright it is not', () => {
  const { width, height } = PICTURE, upright = runner({ bounce: 8 });
  const aside: PoseFrame[] = upright.map(f => ({ ...f, x: f.y.map(y => height - y), y: f.x }));
  assert.equal(notARun(analyseGait(upright, { width, height, heightCm: 178 }).run), false);
  for (const heightCm of [178, null]) assert.equal(notARun(analyseGait(aside, { width: height, height: width, heightCm, view: 'side' }).run), true);
});

test('seconds are rounded before they are cut into minutes', () => {
  assert.deepEqual([clock(59.97, 1), clock(59.7), clock(119.96, 1), clock(59.94, 1), clock(0, 1), clock(61.01, 2)], ['1:00.0', '1:00', '2:00.0', '0:59.9', '0:00.0', '1:01.01']);
  assert.equal(inPolish(() => clock(61.01, 2)), '1:01,01');
});

test('problems are told in the language of the page, an unknown one with the words of the browser', () => {
  const told = (message: string) => inPolish(() => problemText(message));
  assert.equal(told('The video has no frames'), 'Nagranie nie ma klatek');
  assert.match(told('Could not fetch pose.onnx (host: network error)'), /Nie udało się pobrać sieci/);
  assert.match(told('Input has an unsupported or unrecognizable format.'), /nie da się odczytać/);
  assert.match(told('Quota: The current transaction exceeded its limits'), /zabrakło miejsca/);
  assert.match(told('No "moov" box found; the file is invalid or incomplete.'), /^Plik jest uszkodzony albo niepełny/);
  assert.match(told('Decoder error.'), /^Plik jest uszkodzony/);
  for (const gone of ['network error', 'A requested file or directory could not be found at the time an operation was processed.', 'The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.'])
    assert.match(told(gone), /^Nie udało się odczytać pliku/, gone);
  assert.match(told('Internal error opening backing store for indexedDB.open.'), /pamięci/);
  assert.equal(told('Something else'), 'Wystąpił błąd, którego ta strona nie zna. Komunikat przeglądarki: Something else');
});

const SLOW: Partial<RunMetrics> = { camera_view: 'side', slow_motion: [[1.48, 5.56]], analysis_duration_s: 6.28, step_count: 12 };
const RHYTHM = { cadence_spm: 179, avg_ground_contact_ms: 159, avg_flight_time_ms: 161 }, NONE = { cadence_spm: null, avg_ground_contact_ms: null, avg_flight_time_ms: null };

test('a video partly in slow motion says from when to when, and what comes from the rest of it', () => {
  const run = { ...SLOW, ...RHYTHM }, parts: RunMetrics['slow_motion'] = [[0.48, 1.2], [2.04, 3.12], [4.4, 5.56]];
  assert.equal(slowMotion(run), 'The video is in slow motion from 0:01.5 to 0:05.6. Cadence and the times of contact and flight come from the rest of it, the angles from all of it.');
  assert.equal(inPolish(() => slowMotion(run)), 'Nagranie jest w zwolnionym tempie od 0:01,5 do 0:05,6. Kadencja oraz czasy kontaktu i lotu pochodzą z pozostałej części, a kąty z całości.');
  assert.match(slowMotion({ ...run, slow_motion: parts.slice(1) })!, /motion from 0:02\.0 to 0:03\.1 and from 0:04\.4 to 0:05\.6\. /);
  assert.match(slowMotion({ ...run, slow_motion: parts })!, /motion from 0:00\.5 to 0:01\.2, from 0:02\.0 to 0:03\.1, and from 0:04\.4 to 0:05\.6\. /);
  assert.match(inPolish(() => slowMotion({ ...run, slow_motion: parts })!), /tempie od 0:00,5 do 0:01,2, od 0:02,0 do 0:03,1 i od 0:04,4 do 0:05,6\. /);
  // No time that the page does not show: from behind there is none of contact, and the rest may be too short for the cadence
  assert.match(slowMotion({ ...run, camera_view: 'rear', avg_ground_contact_ms: null })!, /\. The cadence comes from the rest/);
  assert.match(slowMotion({ ...run, avg_flight_time_ms: null })!, /\. Cadence and the time of contact come from the rest/);
  assert.match(slowMotion({ ...run, cadence_spm: null })!, /too short to tell the cadence and gives only the times of contact and flight\. /);
  assert.deepEqual([whyPartial(run), noSteps(run)], [[], false]);
});

test('in slow motion all the way there are steps and angles, and the score is partial for a reason of its own', () => {
  const all = { ...SLOW, ...NONE, slow_motion: [[0, 4.583]], analysis_duration_s: 4.583333, step_count: 2 } as typeof SLOW & typeof NONE;
  assert.equal(noSteps(all), false);
  assert.match(slowMotion(all)!, /^The video is in slow motion\. The angles can be told from it, but not the cadence or the times/);
  assert.match(inPolish(() => slowMotion(all)!), /^Nagranie jest w zwolnionym tempie\. Można z niego odczytać kąty, ale nie kadencję/);
  const reasons = (run: Partial<RunMetrics>) => whyPartial({ ...all, ...run }).map(text => /slow motion/.test(text) ? 'slow' : /From the front/.test(text) ? 'view' : text);
  assert.deepEqual([reasons({}), reasons({ camera_view: 'rear' })], [['slow'], ['view', 'slow']]);
  assert.deepEqual([reasons({ avg_ground_contact_ms: 147 }), reasons({ cadence_spm: 179 }), reasons({ ...RHYTHM, camera_view: 'front' })], [['slow'], ['slow'], ['view']]);
  // One landing is no step at any speed
  assert.equal(noSteps({ ...all, step_count: 1 }), true);
  // An analysis of an older version says nothing of slow motion
  const { slow_motion: _, ...old } = all;
  assert.deepEqual([slowMotion(old), noSteps(old), whyPartial(old), slowMotion({ ...old, slow_motion: [] })], [null, true, [], null]);
});

test('the exported video has a partial score marked, and no cadence that comes from slow motion', () => {
  const written = (run: Partial<RunMetrics>, overall_score = 86.6) =>
    captions({ run: { ...analyseGait([], { ...PICTURE, heightCm: null }).run, foot_strike_pattern: 'Midfoot', ...run }, evaluation: { overall_score } } as Parameters<typeof captions>[0]);
  assert.deepEqual(written({ ...SLOW, ...RHYTHM }), ['isoStride Motion · 87/100', '179 steps/min', 'Midfoot']);
  assert.deepEqual(written({ ...SLOW, ...NONE }), ['isoStride Motion · 87/100 · partial', 'Midfoot']);
  assert.deepEqual(inPolish(() => written({ ...SLOW, ...NONE })), ['isoStride Motion · 87/100 · częściowa', 'Śródstopie']);
  assert.deepEqual(written({ cadence_spm: 36 }), ['isoStride Motion', 'Midfoot']);   // measured by an older version
  assert.deepEqual(written(NONE), ['isoStride Motion', 'Midfoot']);
});

test('charts and tables tell which part of the video is in slow motion', () => {
  const { width, height } = PICTURE;
  // Four times slower for a second and a half of the run
  const film = runner({ fps: 240, seconds: 5, bounce: 8 }).filter(({ timestampMs: ms }, i) => i % 4 === 0 || ms >= 1500 && ms < 3000)
    .map((f, index) => ({ ...f, index, timestampMs: index * 1000 / 60 }));
  const measured = measure(film, width, height, { heightCm: null }), { run, charts, tables } = report(film, width, height, null, measured);
  assert.equal(run.slow_motion.length, 1);
  assert.deepEqual(charts.slow, run.slow_motion);
  const [from, to] = run.slow_motion[0], inside = charts.rows.filter((_, i) => slowAt(charts, i));
  assert.ok(Math.abs(from - 1.5) < 0.7 && Math.abs(to - 7.5) < 0.7, `from ${from} to ${to} s`);   // the speed may change over the two steps beside it
  assert.deepEqual([inside[0].t, inside.at(-1)!.t].map(t => t.toFixed(3)), [from, to].map(t => t.toFixed(3)));
  const last = charts.rows.length - 1, first = charts.rows.indexOf(inside[0]);
  assert.deepEqual([slowAt(charts, 0, first - 1), slowAt(charts, 0, first), slowAt(charts, 0, last), slowAt({ ...charts, slow: undefined }, 0, last)], [false, true, true, false]);
  assert.match(tables.run.split('\n')[1], new RegExp(`"\\[\\[${from},${to}\\]\\]"`));
  const [names, ...lines] = framesCsv(measured.frames, run.slow_motion).trim().split('\n');
  assert.match(names, /,slow_motion$/);
  assert.equal(lines.filter(l => l.endsWith(',True')).length, inside.length);
  assert.doesNotMatch(framesCsv(measured.frames), /slow_motion/);
});
