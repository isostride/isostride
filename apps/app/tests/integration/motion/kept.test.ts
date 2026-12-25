/** An analysis is kept as JSON, which has no NaN, no infinity and no undefined: what is read back has to be what was measured. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { type GaitOptions, measure, type PoseFrame, report } from '@isostride/core/motion';
import { reference } from './reference';
import { PICTURE, runner } from './runner';

const films: { name: string; options: GaitOptions; poses: PoseFrame[] }[] = [
  ...reference('skeletons'),
  { name: 'a runner of numbers', options: { ...PICTURE, heightCm: 178 }, poses: runner({ bounce: 8 }) },
  { name: 'nobody measured', options: { ...PICTURE, heightCm: null }, poses: runner({ seconds: 0.5 }) },
];

/** Where a value does not come back the same. */
function lost(value: unknown, at = ''): string[] {
  if (typeof value === 'number') return Number.isFinite(value) ? [] : [`${at} is ${value}`];
  if (value === undefined) return [`${at} is undefined`];
  if (value === null || typeof value !== 'object') return [];
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== Array.prototype) return [`${at} is a ${proto.constructor.name}`];
  return Object.entries(value).flatMap(([k, v]) => lost(v, `${at}.${k}`));
}

for (const { name, options: { width, height, heightCm }, poses } of films) test(`what is measured in ${name} is the same after it was kept`, () => {
  const measured = report(poses, width, height, heightCm, measure(poses, width, height, { heightCm }));
  assert.deepEqual(lost(measured).slice(0, 10), []);
  assert.deepEqual(lost(poses).slice(0, 10), []);
});
