/**
 * Answers checked before: what NumPy and SciPy give, and the skeletons and landmarks of the Python version this page grew out of. They are data, and nothing computes them anew.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

/** Measured in films of real people, so beside the runner's FIT files and not in the repo (test_data/ is ignored by git). */
export const REFERENCE = path.resolve(import.meta.dirname, '../../../test_data/motion');

export const reference = (name: string) =>
  JSON.parse(gunzipSync(readFileSync(path.join(REFERENCE, `${name}.json.gz`))).toString());

/** Equal in every field; numbers may differ by the tolerance, relative above 1. */
export function same(actual: unknown, wanted: unknown, at = '', tolerance = 1e-9) {
  if (typeof actual === 'number' && typeof wanted === 'number') {
    assert.ok(Math.abs(actual - wanted) <= tolerance * Math.max(1, Math.abs(wanted)), `${at}: ${actual}, wanted ${wanted}`);
  } else if (actual && wanted && typeof actual === 'object' && typeof wanted === 'object') {
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(wanted).sort(), at);
    for (const [key, value] of Object.entries(wanted))
      same((actual as Record<string, unknown>)[key], value, `${at}.${key}`, tolerance);
  } else assert.equal(actual, wanted, at);
}
