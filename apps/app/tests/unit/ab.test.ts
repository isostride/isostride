import fs from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { RECOMMENDATIONS_PATH, fromRecommendation, writeDefinitions, type BlockInstance, type BlockInstancesFile, type Recommendation } from '@isostride/core/blocks';
import { runBlocks } from '@isostride/core/detection';
import { BELOW, FROM, abCsv, byField, computeAb, contextFieldsOf, cutOf, fieldValue, interleaved, hash, isRange, parseRange, splitName, splitOf } from '@isostride/core/compare';
import type { IndexedRun } from '@isostride/core/kernel';
import { rng } from '@isostride/core/stats';
import { PATHS, readJson } from '@isostride/core/fs';
import { importFolder } from '@isostride/core/pipeline';
import { TEST_DATA, makeDataFolder, recordMeasure } from '../support/fixtures';
import { days, inst } from '../support/instances';

/** 8 + 8 promenade passes: A every other week, B the weeks between (rotated). */
function shoes(gctA: number[], gctB: number[], rotated = true) {
  const d = days('2026-08-03', 16);
  const a = gctA.map((v, k) => inst(rotated ? d[2 * k] : d[k], { metrics: { groundContactTime: v }, run: { shoes: 'Shoes A' } }));
  const b = gctB.map((v, k) => inst(rotated ? d[2 * k + 1] : d[8 + k], { metrics: { groundContactTime: v }, run: { shoes: 'Shoes B' } }));
  return [...a, ...b];
}
const split = byField('shoes', 'Shoes A', 'Shoes B');

describe('A/B comparison', () => {
  it('Shoe A/B comparison', () => {
    const r = computeAb(shoes([249, 251, 248, 252, 250, 249, 251, 250], [244, 246, 243, 245, 244, 246, 245, 243]), 'def', 'groundContactTime', split, ['Shoes A', 'Shoes B']);
    expect(r.a.points).toHaveLength(8);
    expect(r.b.points).toHaveLength(8);
    expect(r.difference).toBeCloseTo(-5.5, 6);
    expect(r.ci![0]).toBeLessThan(r.difference!);
    expect(r.ci![1]).toBeGreaterThan(r.difference!);
    expect(r.verdict).not.toBeNull();
    expect(r.warnings).toEqual([]);
  });
});

describe('A/B verdict rule', () => {
  it('Verdict: Change', () => {
    // B is 6 ms shorter with ±1 ms spread: the interval excludes zero and 6 > noise.
    const r = computeAb(shoes([250, 251, 249, 250, 251, 249, 250, 250], [244, 245, 243, 244, 245, 243, 244, 244]), 'def', 'groundContactTime', split);
    expect(r.difference).toBeCloseTo(-6, 6);
    expect(r.ci![1]).toBeLessThan(0);
    expect(r.difference!).toBeLessThan(-r.noise!);
    expect(r.verdict).toBe('change');
  });

  it('Verdict below noise', () => {
    // B is 1 ms shorter but instances spread ±3 ms: the difference is within the noise.
    const r = computeAb(shoes([247, 253, 250, 248, 252, 250, 246, 254], [246, 252, 249, 247, 251, 249, 245, 253]), 'def', 'groundContactTime', split);
    expect(Math.abs(r.difference!)).toBeLessThan(r.noise!);
    expect(r.verdict).toBe('no detectable change');
  });
});

describe('Confounding warning', () => {
  it('Shoes changed for good', () => {
    const r = computeAb(shoes([250, 251, 249, 250, 251, 249, 250, 250], [244, 245, 243, 244, 245, 243, 244, 244], false), 'def', 'groundContactTime', split, ['Shoes A', 'Shoes B']);
    expect(r.warnings[0]).toMatch(/^Shoes A and Shoes B do not interleave in time.*Rotate between them/);
    expect(interleaved(['2026-08-01', '2026-08-15'], ['2026-08-08'])).toBe(true);
    expect(interleaved(['2026-08-01', '2026-08-08'], ['2026-08-15'])).toBe(false);
  });
});

describe('Minimum instance count', () => {
  it('A/B side of three, no verdict', () => {
    const all = shoes([250, 251, 249, 250, 251, 249], [244, 245, 243]);
    const r = computeAb(all, 'def', 'groundContactTime', split);
    expect([r.a.points.length, r.b.points.length]).toEqual([6, 3]);
    expect(r.difference).not.toBeNull();
    expect(r.verdict).toBeNull();
  });
});

describe('Export to CSV', () => {
  it('Export A/B result to CSV', () => {
    const r = computeAb(shoes([250, 251, 249, 250, 251, 249, 250, 250], [244, 245, 243, 244, 245, 243, 244, 244]), 'def', 'groundContactTime', split, ['Shoes A', 'Shoes B']);
    const [head, row] = abCsv(r, 'Promenade NE').trim().split('\n');
    expect(head).toContain('difference,raw_difference,ci_low,ci_high,noise,verdict');
    expect(row).toContain('Shoes A,8,8,250.000,Shoes B,8,8,244.000,-6.000');
    expect(row).toContain(',change,');
  });
});

describe('Split by any dimension', () => {
  it('A split of the efforts by a value of the Log on their day, at the median or at a cut', () => {
    // Six runs, their weight that day from the index's rows (the efforts' copy of the context has none).
    const d = days('2026-09-07', 6);
    const weights = [70.4, 72.1, 70.8, 71.6, 71.2, 72.5];
    const all = d.map((day) => inst(day));
    const runs = new Map(d.map((day, k) => [`run-${day}`, { id: `run-${day}`, startTime: `${day}T07:00:00.000Z`, measured: { weight: weights[k] } } as unknown as IndexedRun]));
    expect(contextFieldsOf(all, runs)).toContain('measured:weight');
    expect(contextFieldsOf(all, runs)).not.toContain('title');
    expect(isRange('measured:weight')).toBe(true);
    expect(isRange('shoes')).toBe(false);
    expect(fieldValue('measured:weight', all[1], runs)).toBe(72.1);
    // Without the rows, the copy of the context: no weight there.
    expect(fieldValue('measured:weight', all[1])).toBeNull();
    // The median of six runs, the upper one: three on each side.
    const cut = cutOf('measured:weight', all, runs);
    expect(cut).toBe(71.6);
    const sides = all.map((i) => splitOf('measured:weight', i, cut, runs));
    expect(sides.filter((s) => s === BELOW)).toHaveLength(3);
    expect(sides.filter((s) => s === FROM)).toHaveLength(3);
    expect(all.map((i) => splitOf('measured:weight', i, 71, runs))).toEqual([BELOW, FROM, BELOW, FROM, FROM, FROM]);
    expect(splitName('measured:weight', BELOW, 71.6)).toBe('Body weight under 71.6 kg');
    expect(splitName('measured:weight', FROM, 71.6)).toBe('Body weight 71.6 kg or more');
    expect(parseRange('measured:weight', '71,5')).toBe(71.5);
    // A member of the registry's own list in words; a value of the run's context as it is.
    expect(splitOf('weekday', all[0], null)).toBe('1');
    expect(splitName('weekday', '1', null)).toBe('Monday');
    expect(splitOf('shoes', all[0], null)).toBe('Shoes A');
  });
});
