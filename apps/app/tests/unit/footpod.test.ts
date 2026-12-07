import { describe, expect, it } from 'vitest';
import { judge, judgeAll, podRun, ratioAt, straightStretches, SPEED_REF, type PodRun } from '@/lib/footpod';
import type { Samples } from '@/lib/kernel';

/** Metres of latitude in a degree (the haversine's sphere). */
const M_PER_DEG = (6371008.8 * Math.PI) / 180;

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
    if (east) lon += v / (M_PER_DEG * Math.cos((lat * Math.PI) / 180)); else lat += v / M_PER_DEG;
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
  return { ...podRun({ id, startTime: `${day}T07:00:00Z`, device, metrics: POD, samples, distance: last, duration: samples.t.length })!, ...o };
}

describe('Foot pod accuracy', () => {
  it('Foot pod error on straight stretches', () => {
    const samples = podSamples(1200, twoPaces, err);
    const stretches = straightStretches(samples);
    expect(stretches.length).toBeGreaterThanOrEqual(30);
    const r = run('a', samples);
    const j = judge(r, [r]);
    expect(j.basis).toBe('gps');
    // The line is in the pod's speed: 3.5 m/s reads 3.71 on the pod, 2.5 reads 2.725.
    expect(Math.abs(ratioAt(j.line!, 3.5 * err(3.5)) - 1 - 0.06)).toBeLessThan(0.005);
    expect(Math.abs(ratioAt(j.line!, 2.5 * err(2.5)) - 1 - 0.09)).toBeLessThan(0.005);
    // Turning every 10 s: no straight stretch of 30 s.
    expect(straightStretches(podSamples(1200, twoPaces, err, 10))).toEqual([]);
    // No Stryd's metric: not a pod's run.
    expect(podRun({ id: 'w', startTime: '2026-11-01T07:00:00Z', device: 'COROS PACE 4', metrics: [{ key: 'speed' }, { key: 'power' }], samples, distance: 1, duration: 1 })).toBeNull();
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
    const judged = judgeAll([...pace4, ...pace3, treadmill]);
    expect(judged.get('tm')!.basis).toBe('model');
    expect(judged.get('tm')!.error).toBeCloseTo(0.07, 3);
    // Five stretches at 3 % drawn toward the model's 7 %; two hundred stay near 3 %.
    expect(judge(few, [...pace4, ...pace3, few]).error!).toBeGreaterThan(0.05);
    expect(judge(many, [...pace4, ...pace3, many]).error!).toBeLessThan(0.04);
    // The Stryd worn for its power, the watch's speed from the GPS (its distance on the GPS line): not corrected, left out of the model.
    const gps = run('gps', steady(1.0), {}, 'COROS PACE 4', '2026-10-04');
    expect(gps.gpsSpeed).toBe(true);
    expect(judge(gps, [...pace4, gps])).toMatchObject({ basis: 'gpsSpeed', line: null });
    expect(judge(treadmill, [pace4[1], gps]).error).toBeCloseTo(0.07, 3);
  });
});
