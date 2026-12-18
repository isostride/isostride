import { describe, expect, it } from 'vitest';
import { emptyManifest, isOutdated } from '@isostride/core/fs';
import { ALGORITHM_VERSION } from '@isostride/core/kernel';

describe('Offer recompute on mismatch', () => {
  it('Old version offers recompute', () => {
    expect(isOutdated({ ...emptyManifest(), algorithmVersion: ALGORITHM_VERSION - 1 })).toBe(true);
    expect(isOutdated(emptyManifest())).toBe(false);
    expect(isOutdated(null)).toBe(false);
  });
});
