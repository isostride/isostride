'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDataVersion, useMetrics, SLOT_COLORS, SLOT_SHAPES } from '@/components';
import { readDefinitions, type BlockDefinition, type BlockInstance, type BlockInstancesFile } from '@isostride/core/blocks';
import { instancesInWorker, useChartSettings, useOpenFolder } from '@/lib/client';
import { computeTrend, effortsOfTrends, firstUsableMetric, linkRule, linkRuleId, metricsUsed, parseItems, readComparison, runAsEffort, runName, segmentName, timeDomain, type AnalysisItem, type SeriesEffort } from '@isostride/core/compare';
import { PATHS, readJson, readRunFile } from '@isostride/core/fs';
import { t, tn } from '@isostride/core/i18n';
import type { RunFile, RunsIndex } from '@isostride/core/kernel';
import { CompareViews, type ViewItem } from './CompareViews';

const nothing = () => undefined;

/**
 * A comparison as a widget of the Dashboard (a pin on every card that is a widget: there as on its screen): the views of the
 * Comparisons screen themselves, with nothing to choose, as its link says: the view, the metrics, the series, the points, and
 * the values at the same pace or as recorded. Kept segments read their efforts from the data folder, a rule of the link and a
 * segment saved with the comparison (`segments`) are found in the worker; what is not there any more is said.
 */
export function CompareWidget({ query, segments }: { query: string; /** the segments a saved comparison keeps with it, by code */ segments?: Record<string, BlockDefinition> }) {
  const { folder, handle } = useOpenFolder();
  const params = useMemo(() => new URLSearchParams(query), [query]);
  const items = useMemo(() => parseItems(params.get('items')), [params]);
  const known = useMetrics();
  const [{ join, trend }] = useChartSettings();
  // The runs or the segments changed while the Dashboard stands open: read again.
  const version = useDataVersion();
  const [data, setData] = useState<{ defs: BlockDefinition[]; kept: BlockInstance[]; runs: RunsIndex['runs']; files: Map<string, RunFile> } | null>(null);
  const [adhoc, setAdhoc] = useState<Map<string, BlockInstance[]>>(new Map());

  useEffect(() => {
    let live = true;
    (async () => {
      const [defs, inst, index] = await Promise.all([readDefinitions(folder), readJson<BlockInstancesFile>(folder, PATHS.blockInstances), readJson<RunsIndex>(folder, PATHS.runsIndex)]);
      const files = new Map<string, RunFile>();
      for (const i of items.filter((x) => x.kind === 'run')) { const f = await readRunFile(folder, i.id); if (f) files.set(i.id, f); }
      if (live) setData({ defs: defs.filter((d) => d.status === 'active'), kept: inst?.instances ?? [], runs: index?.runs ?? [], files });
    })().catch(nothing);
    return () => { live = false; };
  }, [folder, items, version]);

  // The segments the link carries: their efforts found in the worker.
  const rules = useMemo(() => items.flatMap((i) => {
    const def = i.kind === 'rule' ? linkRule(i.id, segments) : null;
    return def ? [{ code: i.id, def }] : [];
  }), [items, segments]);
  useEffect(() => {
    if (!rules.length) return;
    const controller = new AbortController();
    let live = true;
    instancesInWorker(rules.map((r) => r.def), handle, undefined, controller.signal)
      .then((got) => live && setAdhoc(new Map(rules.map((r) => [r.code, got[r.def.id] ?? []]))))
      .catch(nothing);
    return () => { live = false; controller.abort(); };
  }, [rules, handle, version]);

  const all = useMemo(() => [...(data?.kept ?? []), ...[...adhoc.values()].flat()], [data, adhoc]);
  const defOf = useCallback((i: AnalysisItem) => (i.kind === 'block' ? data?.defs.find((d) => d.id === i.id) ?? null : i.kind === 'rule' ? rules.find((r) => r.code === i.id)?.def ?? null : null), [data, rules]);
  const shown = useMemo(() => items.filter((i) => (i.kind === 'run' ? data?.files.has(i.id) : defOf(i))), [items, data, defOf]);
  const firstBlock = shown.find((i) => i.kind !== 'run');
  const first = firstBlock ? firstUsableMetric(all, firstBlock.kind === 'rule' ? linkRuleId(firstBlock.id) : firstBlock.id, known.blockKeys) : 'speed'; // i18n-ignore: a metric's key
  const link = useMemo(() => readComparison(params, known.blockKeys, first), [params, known.blockKeys, first]);
  const { metrics, axes, evened } = link;
  const used = useMemo(() => metricsUsed({ metrics, axes }), [metrics, axes]);
  const efforts = useMemo(() => new Map(shown.map((i): [string, SeriesEffort[]] => {
    if (i.kind === 'run') { const f = data!.files.get(i.id); return [i.id, f ? [runAsEffort(f, used)] : []]; }
    const id = i.kind === 'rule' ? linkRuleId(i.id) : i.id;
    return [i.id, effortsOfTrends(used.map((mt) => [mt, computeTrend(all, id, mt, {}, evened)]), evened)];
  })), [shown, data, all, used, evened]);
  const effortsOf = useCallback((i: { id: string }) => efforts.get(i.id) ?? [], [efforts]);
  const instances = useMemo(() => new Map(all.map((i) => [i.id, i])), [all]);
  const instanceOf = useCallback((id: string) => instances.get(id), [instances]);
  const runs = useMemo(() => new Map((data?.runs ?? []).map((r) => [r.id, r])), [data]);

  if (!data) return <p className="muted small" role="status">{t('Reading the comparison…')}</p>;
  const label = (i: AnalysisItem) => {
    if (i.kind !== 'run') return segmentName(defOf(i)!);
    const r = runs.get(i.id);
    return r ? t('Run {name}', { name: runName(r.startTime, r.distance, r.title) }) : t('run');
  };
  const viewItems = shown.map((i): ViewItem => ({ id: i.id, defId: i.kind === 'run' ? null : i.kind === 'rule' ? linkRuleId(i.id) : i.id, label: label(i), color: SLOT_COLORS[i.slot % SLOT_COLORS.length], shape: SLOT_SHAPES[i.slot % SLOT_SHAPES.length] }));
  const gone = (kind: AnalysisItem['kind']) => items.filter((i) => i.kind === kind && !shown.includes(i)).length;
  const [deleted, unsaved, runsGone] = [gone('block'), gone('rule'), gone('run')];
  return (
    <div className="dash-compare">
      {shown.length > 0 && (
        <CompareViews tile={link.kind === 'time' && metrics.length > 1 ? 160 : 220} items={viewItems} metrics={metrics} axes={axes} kind={link.kind} evened={evened}
          seriesBy={link.field ?? 'item'} seriesItem={link.of} cut={link.cut} runs={runs} by={link.by} bins={link.bins} effortsOf={effortsOf} instanceOf={instanceOf} markers={[]}
          domain={timeDomain([...efforts.values()].flat().map((e) => e.t), link.by)} join={join} fit={trend} computing={rules.some((r) => !adhoc.has(r.code))}
          onToggleMetric={nothing} onAxes={nothing} onSeriesBy={nothing} onSeriesItem={nothing} onCut={nothing} onBy={nothing} onBins={nothing} onSwap={nothing} onEvened={nothing} />
      )}
      {deleted > 0 && <p className="muted small">{tn(deleted, 'A segment of this comparison was deleted: it is left out.', '{n} segments of this comparison were deleted: they are left out.')}</p>}
      {runsGone > 0 && <p className="muted small">{tn(runsGone, 'A run of this comparison is not there any more: it is left out.', '{n} runs of this comparison are not there any more: they are left out.')}</p>}
      {unsaved > 0 && <p className="muted small">{tn(unsaved, 'An unsaved segment is not kept: save it in Comparisons to see it here.', '{n} unsaved segments are not kept: save it in Comparisons to see it here.')}</p>}
      <Link className="row-open" href={`/compare?${query}`}>{t('Open in Comparisons →')}</Link>
    </div>
  );
}
