import { describe, expect, it } from 'vitest';
import { backTarget, previousPage, recordAddress, runStartOf, type TrailStore } from '@/components/screenTrail';

const store = (): TrailStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
};

describe('Back to the previous screen', () => {
  it('Back link chosen from the trail', () => {
    // No screen before: back to Runs.
    const s = store();
    expect(backTarget(s)).toEqual({ href: '/', label: 'Log', viaHistory: false });
    // Runs, then Compare whose link changes as it is used, then a run: back to Compare as it was left, through the history.
    recordAddress(s, '/', null);
    recordAddress(s, '/compare', '/');
    recordAddress(s, '/compare?items=b1&tab=segments', '/compare');
    recordAddress(s, '/run?id=r1', '/compare?items=b1&tab=segments');
    expect(backTarget(s)).toEqual({ href: '/compare?items=b1&tab=segments', label: 'Comparisons', viaHistory: true });
    // The run's own link changing (its view in the address) changes nothing.
    recordAddress(s, '/run?id=r1&from=60&to=600', '/run?id=r1');
    expect(backTarget(s)).toEqual({ href: '/compare?items=b1&tab=segments', label: 'Comparisons', viaHistory: true });
    // A second run opened from the first: still back to Compare, by its link (the page right behind is the first run).
    recordAddress(s, '/run?id=r2', '/run?id=r1&from=60&to=600');
    expect(backTarget(s)).toEqual({ href: '/compare?items=b1&tab=segments', label: 'Comparisons', viaHistory: false });
    // From the calendar with a search: back to it, named Runs.
    recordAddress(s, '/?q=tempo', '/run?id=r2');
    recordAddress(s, '/run?id=r3', '/?q=tempo');
    expect(backTarget(s)).toEqual({ href: '/?q=tempo', label: 'Log', viaHistory: true });
    // A screen that only redirects is not a place to go back to.
    recordAddress(s, '/blocks', '/run?id=r3');
    expect(backTarget(s).href).toBe('/?q=tempo');
    // Storage that fails: back to Runs.
    const broken: TrailStore = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    recordAddress(broken, '/compare', null);
    expect(backTarget(broken)).toEqual({ href: '/', label: 'Log', viaHistory: false });
  });

  it('Back to what was shown before, from the history', () => {
    // From the Dashboard: back to it, one step (the back arrow's way), not to Runs.
    expect(previousPage(['/', '/dashboard', '/run?id=20261013-184900'], 2)).toEqual({ href: '/dashboard', label: 'Dashboard', steps: 1 });
    // From another run: back to that run, named by its date; the run's own changes of address passed over.
    expect(previousPage(['/', '/run?id=20261013-184900&from=60&to=600', '/run?id=20261124-180000', '/run?id=20261124-180000&from=0&to=600'], 3))
      .toEqual({ href: '/run?id=20261013-184900&from=60&to=600', label: 'Run of {date}', run: '20261013-184900', steps: 2 });
    // An address that only redirects, or of another site, is passed over; Segments and Compare as they were left.
    expect(previousPage(['/segments?id=b1', '/blocks', '', '/run?id=r1'], 3)).toEqual({ href: '/segments?id=b1', label: 'Segments', steps: 3 });
    expect(previousPage(['/compare?items=r:r1:0&tab=reps', '/run?id=r1'], 1)?.label).toBe('Comparisons');
    // Nothing of the app behind (the run opened in a new tab): none.
    expect(previousPage(['/run?id=r1'], 0)).toBeNull();
    expect(previousPage(['', '/run?id=r1'], 1)).toBeNull();
    // A run's start from its id.
    expect(runStartOf('20261013-184900')).toBe('2026-10-13T18:49:00');
    expect(runStartOf('synthetic')).toBeNull();
  });
});
