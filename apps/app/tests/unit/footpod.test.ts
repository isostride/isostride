import { describe, expect, it } from 'vitest';
import { CURVE_K, calibrationPeriods, correctionOf, judge, judgeAll, needsRewrite, podRun, podSummary, ratioAt, shoeSummary, straightStretches, strydDays, SPEED_REF, type PodOfRun, type PodRun } from '@isostride/core/footpod';
import type { Samples } from '@isostride/core/kernel';

/** Metres of a degree of latitude and of longitude at 52° on the WGS84 ellipsoid (the GPS's, the stretches' lines are measured on it). */
const W = 1 - 0.00669437999014 * Math.sin((52 * Math.PI) / 180) ** 2;
const M_PER_DEG = ((6378137 * (1 - 0.00669437999014)) / W ** 1.5) * (Math.PI / 180);
const M_PER_DEG_EAST = (6378137 / Math.sqrt(W)) * Math.cos((52 * Math.PI) / 180) * (Math.PI / 180);

/**
 * A run of a pod: one sample a second, the true speed by the second, the pod's distance `ratio(v)` times the true
 * one; the GPS exact, north along a meridian, or turning by 90° every `turn` seconds.
 */
function podSamples(seconds: number, speed: (t: number) => number, ratio: (v: number) => number, turn = 0): Samples {
  const s: Samples = { t: [], distance: [], lat: [], lon: [], values: { speed: [], 'dev.formPower': [], power: [] } };
  let lat = 52;
  let lon = 21;
  let pod = 0;
  for (let t = 0; t < seconds; t++) {
    const v = speed(t);
    s.t.push(t);
    s.lat.push(lat);
    s.lon.push(lon);
    s.distance.push(pod);
    s.values.speed!.push(v * ratio(v));
    s.values['dev.formPower']!.push(60);
    s.values.power!.push(250);
    pod += v * ratio(v);
    const east = turn > 0 && Math.floor(t / turn) % 2 === 1;
    if (east) lon += v / M_PER_DEG_EAST; else lat += v / M_PER_DEG;
  }
  return s;
}

const POD = [{ key: 'speed' }, { key: 'dev.formPower' }, { key: 'power' }];
/** The pod's error of the scenario: 6 % too long at 3.5 m/s, 9 % at 2.5 m/s. */
const err = (v: number) => 1.06 + (3.5 - v) * 0.03;
/** Ten minutes at 3.5 m/s, ten at 2.5. */
const twoPaces = (t: number) => (t < 600 ? 3.5 : 2.5);

function run(id: string, samples: Samples, o: Partial<PodRun> = {}, device = 'COROS PACE 4', day = '2026-11-01'): PodRun {
  const last = samples.distance[samples.distance.length - 1]!;
  return { ...podRun({ id, startTime: `${day}T07:00:00Z`, device, metrics: POD, samples, distance: last, duration: samples.t.length }), ...o };
}

/** The Stryd of the gear on the run's day; one set on the run; none. */
const STRYD: PodOfRun = { pod: { id: 's1', name: 'Stryd' }, overridden: false };
const SET: PodOfRun = { ...STRYD, overridden: true };
const NONE: PodOfRun = { pod: null, overridden: false };

describe('Foot pod accuracy', () => {
  it('Foot pod error on straight stretches', () => {
    const samples = podSamples(1200, twoPaces, err);
    const stretches = straightStretches(samples);
    expect(stretches.length).toBeGreaterThanOrEqual(30);
    const r = run('a', samples);
    const j = judge(r, STRYD, [r]);
    expect(j.basis).toBe('gps');
    // The line is in the pod's speed: 3.5 m/s reads 3.71 on the pod, 2.5 reads 2.725.
    expect(Math.abs(ratioAt(j.line!, 3.5 * err(3.5)) - 1 - 0.06)).toBeLessThan(0.005);
    expect(Math.abs(ratioAt(j.line!, 2.5 * err(2.5)) - 1 - 0.09)).toBeLessThan(0.005);
    // Turning every 10 s: no straight stretch of 30 s.
    expect(straightStretches(podSamples(1200, twoPaces, err, 10))).toEqual([]);
    // No Stryd's metric: judged all the same (the gear says whether a pod was worn), not marked a Stryd's.
    const plain = podRun({ id: 'w', startTime: '2026-11-01T07:00:00Z', device: 'COROS PACE 4', metrics: [{ key: 'speed' }, { key: 'power' }], samples, distance: 1, duration: 1 });
    expect(plain.stryd).toBeUndefined();
    expect(r.stryd).toBe(true);
    // No pod in the gear on its day: the watch's own speed, nothing to correct.
    expect(judge(r, NONE, [r])).toMatchObject({ basis: 'watch', podId: null, line: null });
    expect(correctionOf(judge(r, NONE, [r]))).toBeNull();
  });

  it('Foot pod reference on the ellipsoid', () => {
    // Ten minutes north, then ten east (where the sphere made a line 0.32 % short): the pod 6 % too long both ways.
    const xs = straightStretches(podSamples(1200, () => SPEED_REF, () => 1.06, 600));
    const north = xs.filter((x) => x.t < 600).map((x) => x.ratio);
    const east = xs.filter((x) => x.t >= 600).map((x) => x.ratio);
    expect(north.length).toBeGreaterThan(10);
    expect(east.length).toBeGreaterThan(10);
    for (const r of [...north, ...east]) expect(Math.abs(r - 1.06)).toBeLessThan(0.0005);
    // A stretch's bend lengthens its line by CURVE_K times as much: its ratio lower than the pod over the line.
    expect(CURVE_K).toBe(2);
  });

  it('Foot pod error from the model', () => {
    const steady = (r: number) => podSamples(1200, () => SPEED_REF, () => r);
    const pace4 = [run('p6', steady(1.06), {}, 'COROS PACE 4', '2026-10-01'), run('p7', steady(1.07), {}, 'COROS PACE 4', '2026-10-03'), run('p8', steady(1.08), {}, 'COROS PACE 4', '2026-10-05')];
    const pace3 = [run('q2', steady(1.02), {}, 'COROS PACE 3', '2026-10-02')];
    const noGps = steady(1.07);
    noGps.lat = noGps.lat.map(() => null);
    noGps.lon = noGps.lon.map(() => null);
    const treadmill = run('tm', noGps, {}, 'COROS PACE 4', '2026-10-04');
    const few = run('few', steady(1.03), { stretches: 5 }, 'COROS PACE 4', '2026-10-04');
    const many = run('many', steady(1.03), { stretches: 200 }, 'COROS PACE 4', '2026-10-04');
    const judged = judgeAll([...pace4, ...pace3, treadmill], () => STRYD);
    expect(judged.get('tm')!.basis).toBe('model');
    expect(judged.get('tm')!.error).toBeCloseTo(0.07, 3);
    // Five stretches at 3 % drawn toward the model's 7 %; two hundred stay near 3 %.
    expect(judge(few, STRYD, [...pace4, few]).error!).toBeGreaterThan(0.05);
    expect(judge(many, STRYD, [...pace4, many]).error!).toBeLessThan(0.04);
    // The Stryd worn for its power, the watch's speed from the GPS (its distance on the GPS line): not corrected, left out of the model.
    const gps = run('gps', steady(1.0), {}, 'COROS PACE 4', '2026-10-04');
    expect(gps.gpsSpeed).toBe(true);
    expect(judge(gps, STRYD, [...pace4, gps])).toMatchObject({ basis: 'gpsSpeed', line: null });
    expect(judgeAll([pace4[1], gps, treadmill], () => STRYD).get('tm')!.error).toBeCloseTo(0.07, 3);
    // The pod set on the run by the runner is taken at its word: judged by its GPS (near 0, drawn a little toward the model's 7 %).
    const set = judge(gps, SET, [...pace4, gps]);
    expect(set.basis).toBe('gps');
    expect(set.error!).toBeLessThan(0.03);
  });

  it('Foot pod error by pace of a run', () => {
    // Each stretch where it starts in the run, in order, for the chart of the run's error against the pace.
    const stretches = straightStretches(podSamples(1200, twoPaces, err));
    expect(stretches.every((x, i) => i === 0 || x.t > stretches[i - 1].t)).toBe(true);
    // The judgement keeps the model's line the run's own was drawn toward, and the line it takes lies between them.
    const steady = (r: number) => podSamples(1200, () => SPEED_REF, () => r);
    const others = [run('m1', steady(1.07), {}, undefined, '2026-10-01'), run('m2', steady(1.07), {}, undefined, '2026-10-03')];
    const mine = run('m3', steady(1.03), {}, undefined, '2026-10-05');
    const j = judge(mine, STRYD, [...others, mine]);
    expect(j.model!.a).toBeCloseTo(1.07, 2);
    expect(mine.own!.a).toBeCloseTo(1.03, 2);
    expect(ratioAt(j.line!, mine.speed)).toBeGreaterThan(mine.own!.a);
    expect(ratioAt(j.line!, mine.speed)).toBeLessThan(j.model!.a);
    // A run with no pod: no model.
    expect(judge(mine, NONE, [mine]).model).toBeUndefined();
  });

  it('Foot pod calibration changed', () => {
    const steady = (r: number) => podSamples(1200, () => SPEED_REF, () => r);
    const noGps = (r: number) => ({ ...steady(r), lat: new Array(1200).fill(null), lon: new Array(1200).fill(null) });
    const before = [run('b1', steady(1.08), {}, undefined, '2026-12-01'), run('b2', steady(1.07), {}, undefined, '2026-12-03'), run('b3', steady(1.09), {}, undefined, '2026-12-05')];
    // The factor changed in the watch on 9 Dec (3 % too long since): the first run after it judged by its own GPS, not drawn
    // toward the 8 % before.
    const after = run('a1', steady(1.03), {}, undefined, '2026-12-09');
    let j = judgeAll([...before, after], () => STRYD);
    expect(calibrationPeriods([...before, after])).toEqual(['', after.startTime]);
    expect(j.get('a1')).toMatchObject({ basis: 'gps', error: expect.closeTo(0.03, 2) });
    // Runs of each period with no GPS judged by the model of their own period.
    const tmBefore = run('t1', noGps(1.05), {}, undefined, '2026-12-04');
    const tmAfter = run('t2', noGps(1.05), {}, undefined, '2026-12-11');
    j = judgeAll([...before, tmBefore, after, run('a2', steady(1.035), {}, undefined, '2026-12-10'), tmAfter], () => STRYD);
    expect(j.get('t1')!.error).toBeCloseTo(0.08, 2);
    expect(j.get('t2')!.error).toBeCloseTo(0.03, 2);
    // One odd run with the next back on the level: kept in its period, drawn toward it.
    const odd = run('o1', steady(1.03), {}, undefined, '2026-12-06');
    const back = run('b4', steady(1.08), {}, undefined, '2026-12-07');
    expect(calibrationPeriods([...before, odd, back])).toEqual(['']);
    expect(judgeAll([...before, odd, back], () => STRYD).get('o1')!.error!).toBeGreaterThan(0.04);
  });

  it('Foot pod by shoes', () => {
    const steady = (r: number) => podSamples(1200, () => SPEED_REF, () => r);
    const noGps = (r: number) => ({ ...steady(r), lat: new Array(1200).fill(null), lon: new Array(1200).fill(null) });
    // Two pairs worn in turn, the pod 8 % too long in A, 3 % in B; a treadmill run in each.
    const runs = [
      run('a1', steady(1.08), {}, undefined, '2026-12-01'), run('b1', steady(1.03), {}, undefined, '2026-12-02'),
      run('a2', steady(1.07), {}, undefined, '2026-12-03'), run('b2', steady(1.035), {}, undefined, '2026-12-04'),
      run('a3', steady(1.09), {}, undefined, '2026-12-05'), run('b3', steady(1.025), {}, undefined, '2026-12-06'),
      run('ta', noGps(1.05), {}, undefined, '2026-12-07'), run('tb', noGps(1.05), {}, undefined, '2026-12-08'),
    ];
    const inB = (r: PodRun) => r.id.startsWith('b') || r.id === 'tb';
    const of = (r: PodRun): PodOfRun => ({ ...STRYD, shoesId: inB(r) ? 'B' : 'A' });
    const j = judgeAll(runs, of);
    // Each run drawn toward the runs of its own shoes only: no period started by the other pair's level.
    expect(j.get('b2')!.error).toBeCloseTo(0.03, 2);
    expect(j.get('a2')!.error!).toBeGreaterThan(0.07);
    expect(j.get('ta')!.error).toBeCloseTo(0.08, 2);
    expect(j.get('tb')!.error).toBeCloseTo(0.03, 2);
    expect(j.get('tb')!.group).toMatchObject({ shoesId: 'B', period: '' });
    // In sum, a row for each pair: its error now and how much to change the factor in the watch (1 / 1.03: the pod too long, a lower factor).
    const kept = runs.map((r) => { const x = j.get(r.id)!; return { ...r, judged: { basis: x.basis, podId: x.podId, error: x.error, group: x.group } }; });
    const sum = shoeSummary(kept, 's1');
    expect(sum.map((x) => [x.shoesId, x.runs])).toEqual([['B', 4], ['A', 4]]);
    expect(sum[0].change!).toBeCloseTo(1 / 1.03 - 1, 2);
    expect(sum[1].change!).toBeCloseTo(1 / 1.08 - 1, 2);
  });

  it('Foot pod tied to the gear', () => {
    const steady = (r: number) => podSamples(1200, () => SPEED_REF, () => r);
    const old = run('o', steady(1.08), {}, 'COROS PACE 4', '2026-03-01');
    const fresh = run('n', steady(1.02), {}, 'COROS PACE 4', '2026-09-01');
    const tm = run('t', { ...steady(1.05), lat: new Array(1200).fill(null), lon: new Array(1200).fill(null) }, {}, 'COROS PACE 4', '2026-09-02');
    // Two pods by date: each judged by its own runs, a run with no GPS by the model of its pod.
    const byDate = (r: PodRun): PodOfRun => ({ pod: r.startTime < '2026-06' ? { id: 'old', name: 'Stryd 1' } : { id: 'new', name: 'Stryd 2' }, overridden: false });
    const j = judgeAll([old, fresh, tm], byDate);
    expect(j.get('o')).toMatchObject({ podId: 'old', basis: 'gps' });
    expect(j.get('t')).toMatchObject({ podId: 'new', basis: 'model' });
    expect(j.get('t')!.error).toBeCloseTo(0.02, 3);
    // A file written again only when its correction is not the one judged: another pod, basis, none, a step in the error.
    const want = correctionOf(j.get('o')!)!;
    expect(needsRewrite(undefined, null)).toBe(false);
    expect(needsRewrite(undefined, want)).toBe(true);
    expect(needsRewrite(want, null)).toBe(true);
    expect(needsRewrite(want, { ...want, error: want.error + 0.001 })).toBe(false);
    expect(needsRewrite(want, { ...want, error: want.error + 0.005 })).toBe(true);
    expect(needsRewrite(want, { ...want, podId: 'new' })).toBe(true);
    expect(needsRewrite(want, { ...want, basis: 'model' })).toBe(true);
    // Each pod with its watch in sum, from what was kept of the judgements (no line: derived/footpod.json keeps none).
    const kept = new Map([...j].map(([id, x]) => [id, { ...x, line: null }]));
    expect(podSummary([old, fresh, tm], kept)).toEqual([
      expect.objectContaining({ podId: 'new', runs: 2, gps: 1, model: 1, error: expect.closeTo(0.02, 2) }),
      expect.objectContaining({ podId: 'old', runs: 1, gps: 1, error: expect.closeTo(0.08, 2) }),
    ]);
    // The days offered when a Stryd is added: those of the runs holding its metrics.
    expect(strydDays([old, fresh, tm])).toEqual({ from: old.startTime, to: tm.startTime });
    expect(strydDays([{ ...old, stryd: undefined }])).toBeNull();
  });
});
