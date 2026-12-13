import { describe, expect, it } from 'vitest';
import { NO_SEARCH, isSearching, matchesSearch, searchFromParams, searchToParams, type RunSearch } from '@isostride/core/log';
import type { IndexedRun } from '@isostride/core/kernel';

const run = (day: string, km: number, extra: Partial<IndexedRun> = {}): IndexedRun => ({
  id: day, startTime: new Date(`${day}T07:00:00`).toISOString(), file: `${day}.fit`, device: 'COROS PACE 4',
  distance: km * 1000, duration: km * 300, avgSpeed: 1000 / 300, avgHeartRate: 150, temperature: null,
  hasGps: true, laps: 1, metrics: ['speed', 'heartRate'], algorithmVersion: 1, ...extra,
});

describe('Search runs', () => {
  it('Runs matched by a search', () => {
    const tempo = run('2026-10-14', 10, { title: 'COROS test', workoutType: 'tempo', shoes: 'Shoes A', note: 'windy' });
    const easy = run('2026-11-02', 5, { workoutType: 'easy' });
    const found = (s: Partial<RunSearch>) => [tempo, easy].filter((r) => matchesSearch(r, { ...NO_SEARCH, ...s })).map((r) => r.id);
    for (const text of ['coros test', 'october windy', '2026-10', 'wednesday', 'shoes a', 'COROS  TEST']) expect(found({ text })).toEqual(['2026-10-14']);
    expect(found({ tags: [['workoutType', 'tempo']] })).toEqual(['2026-10-14']);
    expect(found({ tags: [['workoutType', 'easy']] })).toEqual(['2026-11-02']);
    // A kind of the runner's own, and two tags at once: a run carries both.
    const trail = run('2026-11-20', 12, { workoutType: 'long', techniqueCue: 'cadence', tags: { k1: 'trail' } });
    const all = [tempo, easy, trail];
    const among = (s: Partial<RunSearch>) => all.filter((r) => matchesSearch(r, { ...NO_SEARCH, ...s })).map((r) => r.id);
    expect(among({ tags: [['k1', 'trail']] })).toEqual(['2026-11-20']);
    expect(among({ tags: [['k1', 'trail'], ['techniqueCue', 'cadence']] })).toEqual(['2026-11-20']);
    expect(among({ tags: [['k1', 'trail'], ['workoutType', 'easy']] })).toEqual([]);
    expect(found({ minKm: 8, maxKm: 12 })).toEqual(['2026-10-14']);
    expect(found({ minKm: 4 })).toEqual(['2026-10-14', '2026-11-02']);
    expect(found({ maxKm: 6 })).toEqual(['2026-11-02']);
    expect(found({})).toEqual(['2026-10-14', '2026-11-02']);
    expect(found({ text: 'october easy' })).toEqual([]);
    expect(found({ text: 'pace 4 nov' })).toEqual(['2026-11-02']);
    // In a link and back; empty parts left out; odd numbers ignored.
    const s: RunSearch = { text: 'coros test', tags: [['workoutType', 'tempo'], ['k1', 'a:b']], minKm: 8, maxKm: 12 };
    const p = searchToParams(s, new URLSearchParams('view=x'));
    expect(p.toString()).toBe('view=x&tag=workoutType%3Atempo&tag=k1%3Aa%3Ab&q=coros+test&min=8&max=12');
    expect(searchFromParams(p)).toEqual(s);
    expect(searchToParams(NO_SEARCH, p).toString()).toBe('view=x');
    expect(searchFromParams(new URLSearchParams('min=-1&max=abc&type=&tag=x'))).toEqual(NO_SEARCH);
    // A link of before: its type a workout type.
    expect(searchFromParams(new URLSearchParams('type=tempo')).tags).toEqual([['workoutType', 'tempo']]);
    expect([isSearching(NO_SEARCH), isSearching(s), isSearching({ ...NO_SEARCH, maxKm: 3 })]).toEqual([false, true, true]);
  });
});
