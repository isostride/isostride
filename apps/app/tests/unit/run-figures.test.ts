import { describe, expect, it } from 'vitest';
import { ofMoment } from '@/components/metrics';
import { blockKeysOf } from '@isostride/core/blocks';
import { KNOWN_METRICS } from '@isostride/core/kernel';
import { DEFAULT_RUN_FIGURES, RUN_FIGURES, parseRunFigures } from '@isostride/core/settings';

/**
 * The figures of a run's head set in Settings, Screens, and HR drift compared on the Compare screen (a Screens
 * tab in Settings with a Run category, and HR drift as the metric that was missing).
 */
describe('Run figures and HR drift', () => {
  it('Figures kept: known ones, once each, in the order given; none saved, the default', () => {
    expect(parseRunFigures(undefined)).toEqual(DEFAULT_RUN_FIGURES);
    expect(parseRunFigures(['hrDrift', 'nothing', 'distance', 'hrDrift'])).toEqual(['hrDrift', 'distance']);
    expect(parseRunFigures([])).toEqual([]);
    expect(DEFAULT_RUN_FIGURES).toContain('hrDrift');
    // One list for the whole run and the selection: what the head and the selection showed before, HR drift among them.
    expect(DEFAULT_RUN_FIGURES).toEqual(['distance', 'moving', 'time', 'pace', 'heartRate', 'elevation', 'hrDrift', 'load', 'form', 'laps', 'share']);
    // The run's load of the whole run only, its laps and share of a selection only.
    expect(RUN_FIGURES.filter((f) => f.only).map((f) => `${f.key}:${f.only}`)).toEqual(['load:run', 'form:run', 'laps:selection', 'share:selection']);
  });

  it('A figure that is a metric of a segment is one the Compare screen compares', () => {
    const catalog = ['speed', 'heartRate', 'cadence', 'power', 'efficiency'].map((k) => KNOWN_METRICS[k]);
    const keys = blockKeysOf(catalog);
    // HR drift wherever efficiency is, right after it; a metric of a stretch, not of a moment.
    expect(keys.slice(keys.indexOf('efficiency'), keys.indexOf('efficiency') + 2)).toEqual(['efficiency', 'hrDrift']);
    expect(ofMoment('hrDrift')).toBe(false);
    for (const f of RUN_FIGURES.filter((x) => x.metric)) expect(keys).toContain(f.metric);
    // Without heart rate, no HR drift.
    expect(blockKeysOf([KNOWN_METRICS.speed])).not.toContain('hrDrift');
  });
});
