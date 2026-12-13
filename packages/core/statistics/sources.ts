import type { Fact } from '@isostride/core/analysis';
import { dayOfTime, type IndexedRun } from '@isostride/core/kernel';
import { criticalByRun, formSeries, markersOverTime, vdotOverTime, type LoadSummary } from '@isostride/core/load';
import { LOAD_MODELS, valuesAtOf, type SettingsFile } from '@isostride/core/settings';
import type { MarkersWeek, ModelThreshold, Sources } from './measures';

/**
 * What the pivot's measures read (the Statistics screen and the MCP server alike): the runs, the Log's measurements and
 * the load model's days up to today; the fitness markers and the model's thresholds from the runs' summaries (their best
 * efforts), each computed once, when a measure asks (null: not read yet, so none).
 */
export function statisticsSources(runs: IndexedRun[], settings: SettingsFile, summaries: Record<string, LoadSummary> | null, today: string): Sources {
  let markers: MarkersWeek[] | null = null;
  let thresholds: Record<ModelThreshold, Fact<IndexedRun>[]> | null = null;
  const loaded = runs.filter((r) => typeof r.load === 'number').map((r) => ({ startTime: r.startTime, load: r.load as number }));
  return {
    runs,
    measurements: settings.measurements ?? [],
    days: formSeries(loaded, settings.performance, today),
    loadUnit: LOAD_MODELS.find((m) => m.key === settings.performance.load)?.unit ?? '',
    markers: () => {
      if (!summaries) return [];
      if (!markers) {
        const weeks = markersOverTime(runs, summaries, today, settings.performance.curve);
        const vdots = vdotOverTime(weeks);
        markers = weeks.map((w, i) => ({ ...w, vdot: vdots[i].vdot, day: w.end < today ? w.end : today }));
      }
      return markers;
    },
    modelThresholds: () => {
      if (!summaries) return { thresholdPace: [], thresholdPower: [] };
      if (!thresholds) {
        const at = valuesAtOf(settings);
        // A run whose day holds no value of the Log: the model's, as the load model takes it there.
        const ofRuns = (by: Record<string, number | null>, held: (r: IndexedRun) => number | null, as: (v: number) => number) => runs.flatMap((r) => {
          const v = by[r.id];
          return held(r) === null && typeof v === 'number' && v > 0 ? [{ day: dayOfTime(r.startTime), value: as(v), run: r }] : [];
        });
        thresholds = {
          thresholdPace: ofRuns(criticalByRun(runs, summaries, 'speed'), (r) => at(r.startTime).thresholdPace, (v) => 1000 / v),
          thresholdPower: ofRuns(criticalByRun(runs, summaries, 'power'), (r) => at(r.startTime).thresholdPower, (v) => v),
        };
      }
      return thresholds;
    },
  };
}
