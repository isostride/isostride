'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useDataVersion } from '@/components';
import { useLocale } from '@/lib/client';
import { PATHS, readJson, type DataFolder } from '@isostride/core/fs';
import { t } from '@isostride/core/i18n';
import type { RunsIndex } from '@isostride/core/kernel';
import { formSeries, performanceReport, type LoadSummary, type ModelKey } from '@isostride/core/load';
import { readSettings, valuesAtOf, type SettingsFile } from '@isostride/core/settings';
import { TrustChip } from '../performance/Assumptions';
import { saysNow } from '../performance/OverviewTab';
import { performanceHref } from '../performance/structure';
import { ModelTrend, TREND_HEIGHT, hasTrend, type TrendData } from './ModelTrend';

/** A value of more characters than this is several figures in a line: set smaller, not over three lines. */
const LONG = 24;

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The tiles of the Dashboard that rest on the models of Performance: a model's value now with its
 * trust and, where it has a history, the last half year of it, and what to do so the models work. The models' report is computed as Performance computes
 * it, once for every such tile (loaded only when the Dashboard has one).
 */
export function ModelTiles({ folder, models, render }: {
  folder: DataFolder;
  /** the models whose tiles are shown */
  models: ModelKey[];
  /** places each tile's body in its frame, by the tile's id */
  render: (id: string, title: string, body: React.ReactNode, chart: boolean) => React.ReactNode;
}) {
  const [data, setData] = useState<{ runs: RunsIndex['runs']; summaries: Record<string, LoadSummary>; settings: SettingsFile } | null>(null);
  const dataVersion = useDataVersion();
  useEffect(() => {
    Promise.all([readJson<RunsIndex>(folder, PATHS.runsIndex), readJson<{ runs: Record<string, LoadSummary> }>(folder, PATHS.loadSummaries), readSettings(folder)])
      .then(([index, sums, settings]) => setData({ runs: index?.runs ?? [], summaries: sums?.runs ?? {}, settings }))
      .catch(() => undefined);
    // Again after an import or a recompute, as the tiles beside them (the model tiles kept what they first read).
  }, [folder, dataVersion]);
  const locale = useLocale();
  const report = useMemo(() => {
    if (!data) return null;
    const today = localDay(new Date());
    const days = formSeries(data.runs.filter((r) => typeof r.load === 'number').map((r) => ({ startTime: r.startTime, load: r.load as number })), data.settings.performance, today);
    const report = performanceReport({ rows: data.runs, summaries: data.summaries, performance: data.settings.performance, hrZones: data.settings.zones.heartRate ?? [], zonesOwn: !data.settings.defaults, days, today, at: valuesAtOf(data.settings) });
    const trend: TrendData = { ...data, days, today, now: report.now };
    return { ...report, trend };
    // locale: the report's texts are built in the language in use.
  }, [data, locale]);

  return (
    <>
      {models.map((key) => {
        const m = report?.models.find((x) => x.key === key);
        return render(`model:${key}`, m ? t(m.name) : t('Model'), !report ? <p className="muted small" style={{ minHeight: hasTrend(key) ? TREND_HEIGHT + 130 : undefined }}>{t('Reading the runs…')}</p> : !m ? <p className="muted small">{t('This model is not there any more.')}</p> : (
          <div className={`dash-model ${hasTrend(key) ? 'charted' : ''}`}>
            <div className={`dash-big tnum ${saysNow(m.key, report.now).length > LONG ? 'long' : ''}`}>{saysNow(m.key, report.now)}</div>
            <TrustChip trust={m.trust} />
            {/* What the figure tells, so the tile is read without its screen. */}
            <p className="muted small">{m.tells}</p>
            <div className="dash-model-trend"><ModelTrend model={key} title={t(m.name)} data={report.trend} /></div>
            <Link className="row-open" href={performanceHref(m.where.tab, m.where.view)}>{t('Fitness →')}</Link>
          </div>
        ), hasTrend(key));
      })}
    </>
  );
}
