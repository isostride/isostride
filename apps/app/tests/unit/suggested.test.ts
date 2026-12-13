import { describe, expect, it } from 'vitest';
import { suggestAnalyses, suggestionId, upsertAnalysis, viewsOf, withViews } from '@isostride/core/compare';
import type { BlockInstance } from '@isostride/core/blocks';
import { inst } from '../support/instances';

/** An effort of a segment on its own day and run, its shoes and its metrics (the others none). */
const effort = (def: string, n: number, shoes: string, metrics: Record<string, number>): BlockInstance =>
  ({ ...inst(`2026-0${1 + (n % 9)}-1${n % 9}`, { runId: `r${n}`, metrics, run: { shoes, heartRateSource: 'wrist' } }), definitionId: def });

describe('Analyses suggested', () => {
  it('Each suggestion on the segment it suits, gone once saved', () => {
    // A segment of 6 efforts in two pairs of shoes, with ground contact; one of 3 in one pair; one of 2 left out.
    const reps = Array.from({ length: 6 }, (_, n) => effort('reps', n, n % 2 ? 'Tempo 1' : 'Tempo 2', { speed: 4, heartRate: 160, groundContactTime: 200 }));
    const easy = Array.from({ length: 3 }, (_, n) => effort('easy', 10 + n, 'Cruise', { speed: 3, heartRate: 140 }));
    const short = Array.from({ length: 2 }, (_, n) => effort('short', 20 + n, 'Cruise', { speed: 3 }));
    const all = [...reps, ...easy, ...short];
    const s = suggestAnalyses(all, ['reps', 'easy', 'short'], []);
    const shoes = s.find((x) => x.key === 'shoes')!;
    // The shoes on the segment of two pairs, their ground contact's distribution, a series a pair.
    expect(shoes.segmentId).toBe('reps');
    expect(Object.fromEntries(new URLSearchParams(shoes.query))).toMatchObject({ items: 'b:reps:0', v: 'dist', dx: 'groundContactTime', series: 'shoes', si: 'reps', views: 'time,dist' });
    // One sensor only: no sensors compared; a single segment's metrics offered on the segment of the most efforts.
    expect(s.some((x) => x.key === 'sensor')).toBe(false);
    expect(s.find((x) => x.key === 'pace-hr')!.segmentId).toBe('reps');
    expect(s.every((x) => x.segmentId !== 'short')).toBe(true);
    // Saved: no longer offered.
    expect(suggestAnalyses(all, ['reps', 'easy', 'short'], [suggestionId('shoes')]).some((x) => x.key === 'shoes')).toBe(false);
    // No segment of 3 efforts: nothing.
    expect(suggestAnalyses(short, ['short'], [])).toEqual([]);
  });
});

describe('Views of an analysis', () => {
  it('Views kept in the link, the one shown among them', () => {
    expect(viewsOf('items=b:x:0')).toEqual(['time', 'dist', 'rel']);
    expect(viewsOf('views=rel,dist,nonsense')).toEqual(['dist', 'rel']);
    // Kept in the link; all three left out of it; the view shown moved to one kept.
    expect(withViews('items=b:x:0&v=rel', ['time', 'dist'])).toBe('items=b%3Ax%3A0&views=time%2Cdist');
    expect(withViews('items=b:x:0&views=dist', ['time', 'dist', 'rel'])).toBe('items=b%3Ax%3A0');
    expect(withViews('v=time', ['rel'])).toBe('v=rel&views=rel');
  });
});

describe('Description of an analysis', () => {
  it('A description kept, kept again when saved in place, gone when emptied', () => {
    const first = upsertAnalysis([], { name: 'Shoes', query: 'items=b:x:0', description: '  Which shoes wear me out least  ' });
    expect(first.saved.description).toBe('Which shoes wear me out least');
    // Saved again in place without one given: the one it had.
    const again = upsertAnalysis(first.list, { id: first.saved.id, name: 'Shoes', query: 'items=b:x:0&v=dist' });
    expect(again.saved.description).toBe('Which shoes wear me out least');
    // Emptied: none.
    expect(upsertAnalysis(again.list, { id: first.saved.id, name: 'Shoes', query: 'items=b:x:0', description: ' ' }).saved).not.toHaveProperty('description');
  });
});
