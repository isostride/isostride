'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChartKindSwitch, EditButton, Expandable, ItemKey, ReadError, useDataVersion, useMetrics, SLOT_COLORS, SLOT_SHAPES, type ChartKind, type Marker, type OverTimeGroup, eager } from '@/components';
import { RECOMMENDATIONS_PATH, asRule, definitionFromProfile, definitionFromRoute, definitionFromRule, encodeRule, fromRecommendation, readDefinitions, writeDefinitions, type BlockDefinition, type BlockInstance, type BlockInstancesFile, type BlockMetric, type Recommendation, type Rule, ruleOf } from '@isostride/core/blocks';
import { instancesInWorker, runInWorker, similarInWorker, useChartSettings, useOpenFolder } from '@/lib/client';
import { ANALYSIS_VIEWS, MAX_ITEMS, SAVED_PARAM, addItem, type SavedAnalysesFile, computeTrend, effortsOfTrends, firstUsableMetric, formatItems, tileQuery, timeDomain, instancesCsv, linkRule, linkRuleId, metricsUsed, parseItems, readComparison, runAsEffort, runMean, type AnalysisItem, type SeriesEffort, type ViewAxes } from '@isostride/core/compare';
import type { SeriesBy } from './CompareViews';
import { PATHS, isOutdated, readJson, readManifest, readRunFile } from '@isostride/core/fs';
import { t, tn } from '@isostride/core/i18n';
import { readGear, type Gear } from '@isostride/core/gear';
import type { RunFile, RunsIndex } from '@isostride/core/kernel';
import { runName, segmentName, similarName } from '@isostride/core/compare';
import { runHref } from './links';
import type { BuilderOptions } from '@isostride/core/statistics';
import { isUnsaved, keepUnsaved, readUnsaved, rememberSaved } from './unsaved';
import { ComparisonsTabs } from './ComparisonsTabs';

// The tabs' parts load when the tab is first opened (ADR "Built with React": 200 KB of script per route).
/** The views of the segments' efforts: over time, their distribution, one metric against another (and a split of them in two). */
const CompareViews = eager(() => import('./CompareViews').then((m) => m.CompareViews), () => <div className="card chart muted small" style={{ padding: 18 }}>{t('Reading the runs…')}</div>);
/** The picker and the sheet that edits a block, loaded when they open. */
/** The saved analyses: loaded after the screen (requirement "Saved analyses"). */
// Its room held while it loads, as wide as any of its words: the head's chips beside it never move (Core Web Vitals).
const SavedAnalyses = eager(() => import('./SavedAnalyses').then((m) => m.SavedAnalyses), () => <div className="saved-analyses" />);
/** Pin to the Dashboard, in the Over time card's corner: loaded after the screen, as the budget wants. */
const PinButton = eager(() => import('../dashboard/PinButton').then((m) => m.PinButton));
const SavedList = eager(() => import('./SavedAnalyses').then((m) => m.SavedList));
const AddDialog = eager(() => import('./AddDialog').then((m) => m.AddDialog));
const BlockSheet = eager(() => import('../segments/BlockSheet').then((m) => m.BlockSheet));

const DAY = 86_400_000;
/** The item Analysis opens with: every run, whole (a rule with nothing set). */
const ALL_RUNS = encodeRule(ruleOf({ type: 'run' }));


/** The sections of the screen, one at a time (requirement "Analysis sections as tabs"). */
// No pace or power curve here (it makes no sense in an analysis of segments, so it was removed): the Performance screen has the best efforts.
/**
 * No tabs (instead of Trends and Efforts A/B, switches between the kinds of view): the kind of view in the link (v=dist,
 * v=rel; over time when left out), a split in two (split=<field>&sa=<value A>&sb=<value B>&ab=<segment>), the axes swapped (sw=1).
 * Links of the tabs of before: tab=ab opens the distribution split in two, the others over time.
 */
/** The run screen of a run, with a stretch of it selected when one is given. */
/** A part of a run as a link carries it: <run id>~<from s>~<to s>; null when it is not one. */
function partOf(text: string | null): { runId: string; from: number; to: number } | null {
  const [runId, a, b] = (text ?? '').split('~');
  const [from, to] = [Number(a), Number(b)];
  return runId && Number.isFinite(from) && Number.isFinite(to) && to > from ? { runId, from, to } : null;
}
/** The definition a link item carries: an unsaved segment of this tab (t~…), or a rule in the link. */
function linkDef(code: string): BlockDefinition | null {
  const unsaved = readUnsaved(code);
  return unsaved ? { ...unsaved, id: linkRuleId(code) } : linkRule(code);
}

export default function AnalysisPageWrapper() {
  return <Suspense><AnalysisPage /></Suspense>;
}

/**
 * Analysis (requirements "Analysis workspace" and "Blocks defined in Analysis"): the runner
 * chooses the data, blocks built from a rule here, kept blocks, blocks found in the runs, or
 * single runs; the app selects their segments and compares them for several metrics on stacked
 * Over time charts, its efforts by run, and A/B.
 * The items live in the URL.
 */
function AnalysisPage() {
  const params = useSearchParams();
  const router = useRouter();
  const { folder, handle } = useOpenFolder();
  // The folder's metrics (requirement "Every metric offered everywhere") and how each is shown.
  const known = useMetrics();
  const METRICS = useMemo(() => known.blockKeys.map(known.view), [known]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [outdated, setOutdated] = useState(false);
  const [defs, setDefs] = useState<BlockDefinition[]>([]);
  const [kept, setKept] = useState<BlockInstance[]>([]);
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [runs, setRuns] = useState<RunsIndex['runs']>([]);
  const [gear, setGear] = useState<Gear[]>([]);
  const [options, setOptions] = useState<BuilderOptions>({ workoutTypes: [], techniqueCues: [], shoes: [], heartRateSources: [], devices: [], layouts: [] });
  const [optionsRead, setOptionsRead] = useState(false);
  const [files, setFiles] = useState<Map<string, RunFile>>(new Map());
  /** the segments of the rules in the link, and the version of the data they were found in */
  const [adhoc, setAdhoc] = useState<Map<string, { version: number; found: BlockInstance[] }>>(new Map());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Join points and the trend line: in Settings, Charts (where the runner wanted them).
  const [{ join: joinPoints, trend: trendLine }] = useChartSettings();
  // Each segment's values evened out to the same pace, or as recorded: one choice for Trends and A/B, kept in the
  // link (pace=raw when off) (corrected and raw were offered in too many places).
  const corrected = params.get('pace') !== 'raw';
  const setCorrected = (on: boolean) => {
    const q = new URLSearchParams(params.toString());
    if (on) q.delete('pace'); else q.set('pace', 'raw');
    router.replace(`/compare?${q.toString()}`);
  };
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<AnalysisItem | null>(null);
  // What the editor offers to choose runs by: read when the editor first opens (the screen's script stays small).
  useEffect(() => {
    if (optionsRead || !editing) return;
    setOptionsRead(true);
    import('@isostride/core/statistics').then((m) => m.builderOptions(folder, runs)).then(setOptions).catch(() => undefined);
  }, [optionsRead, editing, folder, runs]);
  /** the efforts drawn on the overlay of the Efforts tab, per segment, by key (run:start) */

  const load = useCallback(async () => {
    // The segments a saved comparison keeps with it: its link opens in any tab.
    rememberSaved((await readJson<SavedAnalysesFile>(folder, PATHS.analyses).catch(() => null))?.analyses ?? []);
    setDefs((await readDefinitions(folder)).filter((d) => d.status === 'active'));
    setKept((await readJson<BlockInstancesFile>(folder, PATHS.blockInstances))?.instances ?? []);
    setRecs((await readJson<{ recommendations: Recommendation[] }>(folder, RECOMMENDATIONS_PATH))?.recommendations ?? []);
    const rows = (await readJson<RunsIndex>(folder, PATHS.runsIndex))?.runs ?? [];
    setRuns(rows);
    setGear(await readGear(folder));
    setOutdated(isOutdated(await readManifest(folder)));
    setLoaded(true);
  }, [folder]);
  // Read again when an import or a recompute ends (one started by itself included).
  const dataVersion = useDataVersion();
  const reload = useCallback(() => { setFailed(false); load().catch(() => setFailed(true)); }, [load]);
  useEffect(() => { reload(); }, [reload, dataVersion]);

  // The items live in the URL; with none given, none (the screen starts empty,
  // and a saved analysis opens what it kept), or the segment a link names (def=…).
  const there = useCallback((i: AnalysisItem) => (i.kind === 'block' ? defs.some((d) => d.id === i.id) : i.kind === 'run' ? runs.some((r) => r.id === i.id) : linkDef(i.id) !== null), [defs, runs]);
  const items: AnalysisItem[] = useMemo(() => {
    const given = parseItems(params.get('items'));
    if (given.length || params.has('items')) return given.filter(there);
    const def = params.get('def');
    return def && defs.some((d) => d.id === def) ? [{ kind: 'block' as const, id: def, slot: 0 }] : [];
  }, [params, defs, there]);
  /** what the link names and is not there any more: said, not left out without a word */
  const lost = useMemo(() => (loaded ? parseItems(params.get('items')).filter((i) => !there(i)) : []), [loaded, params, there]);
  // The latest items, ahead of the link: a change after a save must build on what is shown.
  const latest = useRef(items);
  useEffect(() => { latest.current = items; }, [items]);
  const setItems = (next: AnalysisItem[]) => {
    latest.current = next;
    const q = new URLSearchParams(params.toString());
    q.set('items', formatItems(next));
    router.replace(`/compare?${q.toString()}`);
  };

  /** The definition behind a block item: a kept one, or the rule its link carries (or an unsaved segment of this tab). */
  const defOf = (i: AnalysisItem): BlockDefinition | null => {
    if (i.kind === 'block') return defs.find((d) => d.id === i.id) ?? null;
    return i.kind === 'rule' ? linkDef(i.id) : null;
  };
  const defId = (i: AnalysisItem) => (i.kind === 'rule' ? linkRuleId(i.id) : i.id);
  const blocks = useMemo(() => items.filter((i) => i.kind !== 'run'), [items]);

  // Run files only for the single runs added: kept blocks read the index files, rules are computed in the worker.
  // Read again when the data changed (a video tied to another run): what was read before is shown until then.
  const readAt = useRef(new Map<string, number>());
  useEffect(() => {
    const need = items.filter((i) => i.kind === 'run' && readAt.current.get(i.id) !== dataVersion);
    if (!need.length) return;
    let live = true;
    (async () => {
      const got = await Promise.all(need.map(async (i) => [i.id, await readRunFile(folder, i.id)] as const));
      if (!live) return;
      for (const [id] of got) readAt.current.set(id, dataVersion);
      setFiles((prev) => { const next = new Map(prev); for (const [id, f] of got) if (f) next.set(id, f); else next.delete(id); return next; });
    })().catch(() => undefined);
    return () => { live = false; };
  }, [items, dataVersion, folder]);

  // The segments of the rules that live in the link, computed now in the worker, once per rule and version of the data.
  const want = useMemo(() => JSON.stringify([dataVersion, items.filter((i) => i.kind === 'rule' && adhoc.get(i.id)?.version !== dataVersion).map((i) => i.id)]), [items, adhoc, dataVersion]);
  useEffect(() => {
    const [version, codes] = JSON.parse(want) as [number, string[]];
    if (!codes.length) return;
    const controller = new AbortController();
    let live = true;
    const wanted = codes.flatMap((code) => { const d = linkDef(code); return d ? [d] : []; });
    instancesInWorker(wanted, handle, (p) => live && setProgress({ done: p.done, total: p.total }), controller.signal)
      .then((got) => live && setAdhoc((prev) => { const next = new Map(prev); for (const code of codes) next.set(code, { version, found: got[linkRuleId(code)] ?? [] }); return next; }))
      .catch(() => undefined)
      .finally(() => live && setProgress(null));
    return () => { live = false; controller.abort(); };
  }, [want, handle]);

  const all = useMemo(() => [...kept, ...[...adhoc.values()].flatMap((a) => a.found)], [kept, adhoc]);

  // The metrics chosen live in the URL too (m=speed,heartRate); none given: the first with a result.
  const firstBlock = blocks[0] ? defId(blocks[0]) : null;
  const keys = known.blockKeys;
  // i18n-ignore: a metric's key
  const first = useMemo(() => (firstBlock ? firstUsableMetric(all, firstBlock, keys) : 'speed'), [all, firstBlock, keys]);
  // What the link says of the views (core/compare readComparison): the kind of view, the metrics and the axes, the series and the points.
  const link = useMemo(() => readComparison(params, keys, first), [params, keys, first]);
  const { kind, views, metrics, axes, cut, by, bins, evened } = link;
  const toggleMetric = (k: BlockMetric) => {
    const next = metrics.includes(k) ? metrics.filter((x) => x !== k) : METRICS.map((x) => x.key).filter((x) => x === k || metrics.includes(x));
    if (!next.length) return;
    const q = new URLSearchParams(params.toString());
    q.set('m', next.join(','));
    router.replace(`/compare?${q.toString()}`);
  };
  // The tab, in the URL (tab=segments, tab=ab; Trends when left out).
  const tabParam = params.get('tab');
  // A part of a run to compare with the efforts like it (Compare similar on the Run screen, Similar by an
  // effort): similar=<run id>~<from s>~<to s>. Its efforts on the same route and of the same profile are found
  // in the worker and come in as unsaved segments, each only when it finds some; the part stays the
  // reference (ref=…).
  const similar = useMemo(() => partOf(params.get('similar')), [params]);
  const [finding, setFinding] = useState<string | null>(null);
  // What a search found none of is no longer said once something else is added or taken away.
  const counted = useRef(items.length);
  useEffect(() => {
    if (counted.current === items.length) return;
    counted.current = items.length;
    if (!similar) setFinding(null);
  }, [similar, items.length]);
  useEffect(() => {
    if (!similar) return;
    const controller = new AbortController();
    setFinding(t('Finding the efforts like this part…'));
    similarInWorker(similar, handle, undefined, controller.signal).then((r) => {
      const ref = r.reference;
      const add: BlockDefinition[] = [];
      if (r.route.length && r.track.length) add.push({ ...definitionFromRoute(r.track, r.key?.pace ?? null), name: similarName('route', ref) });
      if (r.profile.length && r.key) add.push({ ...definitionFromProfile(r.key), name: similarName('profile', ref) });
      let next = latest.current;
      const codes: string[] = [];
      for (const d of add) { const code = keepUnsaved(d); codes.push(code); next = addItem(next, 'rule', code); }
      const q = new URLSearchParams(params.toString());
      q.delete('similar');
      q.set('ref', `${similar.runId}~${similar.from}~${similar.to}`);
      q.set('items', formatItems(next));
      setFinding(add.length ? null : t('No other run passes over this part, and no effort of another run is alike enough.'));
      router.replace(`/compare?${q.toString()}`);
    }).catch((e: unknown) => { if (!(e instanceof DOMException && e.name === 'AbortError')) setFinding(e instanceof Error ? e.message : String(e)); });
    return () => controller.abort();
    // The search follows the part asked for only.
  }, [similar]);
  // The description of the saved analysis open (a=), read again as the link changes (saved again, another opened).
  const openedId = params.get(SAVED_PARAM);
  const [openedAbout, setOpenedAbout] = useState<string | null>(null);
  useEffect(() => {
    if (!openedId) { setOpenedAbout(null); return; }
    readJson<SavedAnalysesFile>(folder, PATHS.analyses).then((f) => setOpenedAbout(f?.analyses.find((a) => a.id === openedId)?.description ?? null)).catch(() => setOpenedAbout(null));
  }, [folder, openedId, params]);
  const setKind = (k: ChartKind) => {
    // Lap by lap is the Run screen's alone.
    if (k === 'laps' || !views.includes(k)) return;
    const q = new URLSearchParams(params.toString());
    q.delete('tab');
    if (k === 'time') q.delete('v'); else q.set('v', k);
    router.replace(`/compare?${q.toString()}`);
  };
  // What the series are and what a point is (series and aggregation): series=<field> (the items when left out),
  // si=<segment> whose efforts a field splits, agg=run|week|month (each effort when left out). The items by default, whatever a
  // link of before asked (by default no split by shoes: split=, tab=ab of the A/B of before).
  const seriesBy: SeriesBy = link.field ?? 'item';
  const runRows = useMemo(() => new Map(runs.map((r) => [r.id, r])), [runs]);
  const setParam = (k: string, v: string | null, drop?: string) => {
    const q = new URLSearchParams(params.toString());
    for (const old of ['tab', 'split', 'sa', 'sb', 'ab', drop]) if (old) q.delete(old);
    if (kind !== 'time') q.set('v', kind);
    if (v === null) q.delete(k); else q.set(k, v);
    router.replace(`/compare?${q.toString()}`);
  };
  /** Every metric a view takes: Over time's and the axes'. */
  const used = useMemo(() => metricsUsed({ metrics, axes }), [metrics, axes]);
  const setAxes = (next: Partial<ViewAxes>) => {
    const q = new URLSearchParams(params.toString());
    q.delete('sw');
    for (const [k, v] of Object.entries(next)) { if (v === undefined) continue; if (v === null) q.delete(k); else q.set(k, v); }
    router.replace(`/compare?${q.toString()}`);
  };
  const swap = () => setAxes({ rx: axes.ry, ry: axes.rx ?? undefined });
  // The form, a tab of Analysis at first, is the Performance screen: its old links open there.
  useEffect(() => { if (tabParam === 'form') router.replace('/performance?tab=load'); }, [tabParam, router]);
  // The A/B screen's old links (/compare?def=…, before A/B was a tab here) open A/B on that segment.
  const legacyDef = params.has('items') ? null : params.get('def');
  useEffect(() => {
    if (legacyDef) router.replace(`/compare?items=b:${encodeURIComponent(legacyDef)}:0&tab=ab&ab=${encodeURIComponent(legacyDef)}`);
  }, [legacyDef, router]);

  const color = (i: AnalysisItem) => SLOT_COLORS[i.slot % SLOT_COLORS.length];
  const shape = (i: AnalysisItem) => SLOT_SHAPES[i.slot % SLOT_SHAPES.length];
  const label = (i: AnalysisItem) => {
    if (i.kind !== 'run') { const d = defOf(i); return d ? segmentName(d) : t('segment'); }
    const r = runs.find((x) => x.id === i.id);
    return r ? t('Run {name}', { name: runName(r.startTime, r.distance, r.title) }) : t('run');
  };

  /** Each metric's trends of the blocks added. */
  const trendsBy = useMemo(() => new Map(used.map((mt) => [mt, new Map(blocks.map((i) => [i.id, computeTrend(all, i.kind === 'rule' ? linkRuleId(i.id) : i.id, mt, {}, evened)]))])), [all, blocks, used, evened]);

  /** An item's group of the Over time chart of a metric: a segment's efforts with its trend lines, a run's average. */
  const overTimeOf = (i: AnalysisItem, metric: BlockMetric): OverTimeGroup | null => {
    const base = { key: i.id, label: label(i), color: color(i), shape: shape(i) };
    if (i.kind !== 'run') {
      const tr = trendsBy.get(metric)?.get(i.id);
      if (!tr) return null;
      return {
        ...base,
        points: tr.series.flatMap((s) => s.points.map((p) => ({ t: Date.parse(p.date), v: evened ? p.corrected : p.raw, instance: p.instance, note: t('minute {minute} of the run', { minute: p.instance.context.before.minuteOfRun }), href: runHref(p.instance.runId, p.instance.start, p.instance.end) }))),
        fits: tr.series.flatMap((s) => {
          if (!s.fit) return [];
          const t0 = Date.parse(s.points[0].date);
          const t1 = Date.parse(s.points[s.points.length - 1].date);
          return [{ t0, t1, v0: s.fit.intercept, v1: s.fit.intercept + s.fit.slope * ((t1 - t0) / DAY), noise: s.noise }];
        }),
      };
    }
    const f = files.get(i.id);
    const v = f ? runMean(f, metric) : null;
    return f && v !== null ? { ...base, points: [{ t: Date.parse(f.startTime), v, note: t('average of the run'), href: runHref(f.id) }], fits: [] } : null;
  };
  const groupsFor = (metric: BlockMetric): OverTimeGroup[] => items.flatMap((i) => { const g = overTimeOf(i, metric); return g ? [g] : []; });
  /** The items as the views take them, and an item's efforts of a metric (a run's average for a run added whole). */
  const viewItems = items.map((i) => ({ id: i.id, defId: i.kind === 'run' ? null : defId(i), label: label(i), color: color(i), shape: shape(i) }));
  /** An item's efforts with each metric's value (corrected for pace when chosen); a run added whole, its averages. */
  const effortsOf = useCallback((vi: { id: string }): SeriesEffort[] => {
    const i = items.find((x) => x.id === vi.id);
    if (!i) return [];
    if (i.kind === 'run') {
      const f = files.get(i.id);
      return f ? [runAsEffort(f, used)] : [];
    }
    return effortsOfTrends(used.map((mt) => [mt, trendsBy.get(mt)?.get(i.id)]), evened);
  }, [items, files, used, trendsBy, evened]);
  const instances = useMemo(() => new Map(all.map((i) => [i.id, i])), [all]);
  const instanceOf = useCallback((id: string) => instances.get(id), [instances]);

  // The analysis as its Dashboard widget keeps it: its items, its metrics and how they are shown.
  const pinQuery = tileQuery(params, formatItems(items), metrics);
  // One time range for every Over time chart.
  const groupsByMetric = metrics.map((mt) => ({ mt, groups: groupsFor(mt) }));
  const allT = groupsByMetric.flatMap((g) => g.groups.flatMap((x) => x.points.map((p) => p.t)));
  const domain = timeDomain(allT, by);
  const markers: Marker[] = useMemo(() => gear.map((g) => ({ date: `${g.from}T00:00:00`, label: `${g.type === 'shoes' ? '👟' : '♥'} ${g.name}` })), [gear]);

  const exportCsv = () => {
    const names = new Map(blocks.map((i) => [defId(i), label(i)]));
    const mine = all.filter((i) => names.has(i.definitionId));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([instancesCsv(mine, names, Object.fromEntries((options.kinds ?? []).map((k) => [k.id, k.name])))], { type: 'text/csv' }));
    a.download = 'analysis-instances.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  /** Writes the kept definitions as `change` makes them, detects their segments again and reloads. */
  const keep = async (what: string, change: (all: BlockDefinition[]) => BlockDefinition[]) => {
    setBusy(what);
    try {
      await writeDefinitions(folder, change(await readDefinitions(folder)));
      await runInWorker('blocks', handle);
      await load();
    } finally { setBusy(null); }
  };
  const acceptSuggestion = async (rec: Recommendation) => {
    setAdding(false);
    const def = fromRecommendation(rec, 'active');
    await keep(t('Adding {name}', { name: segmentName(rec) }), (d) => [...d, def]);
    setItems(addItem(latest.current, 'block', def.id));
  };
  const dismissSuggestion = (rec: Recommendation) => keep(t('Dismissing {name}', { name: segmentName(rec) }), (d) => [...d, fromRecommendation(rec, 'rejected')]);
  /** A rule that lives in the link kept in the folder: it stays in the list and can be compared A/B. */
  const saveItem = async (i: AnalysisItem) => {
    const d = linkDef(i.id);
    if (!d) return;
    const def = { ...definitionFromRule(isUnsaved(i.id) ? d.name : '', asRule(d.params, d.tolerances)), tolerances: d.tolerances };
    await keep(t('Saving {name}', { name: segmentName(def) }), (d) => [...d, def]);
    setItems(latest.current.map((x) => (x.id === i.id ? { kind: 'block', id: def.id, slot: x.slot } : x)));
  };
  const saveEdited = async (i: AnalysisItem, d: BlockDefinition) => {
    setEditing(null);
    if (i.kind === 'block') return keep(t('Re-detecting {name}', { name: segmentName(d) }), (ds) => ds.map((x) => (x.id === d.id ? d : x)));
    if (d.params.type !== 'rule') return;
    // An unsaved segment changes under a new code (its efforts are found again); a rule of the link, in the link.
    if (isUnsaved(i.id)) { const code = keepUnsaved({ ...d, id: '' }); return setItems(latest.current.map((x) => (x.id === i.id ? { ...x, id: code } : x))); }
    const { type: _type, ...rule } = d.params;
    setItems(latest.current.map((x) => (x.id === i.id ? { ...x, id: encodeRule(rule as Rule) } : x)));
  };
  const deleteBlock = async (i: AnalysisItem, d: BlockDefinition) => {
    setEditing(null);
    setItems(latest.current.filter((x) => x.id !== i.id));
    await keep(t('Deleting {name}', { name: segmentName(d) }), (ds) => ds.filter((x) => x.id !== d.id));
  };

  if (!loaded) return <div className="page wide-page"><div className="page-head"><h1>{t('Comparisons')}</h1></div>{failed && <ReadError onRetry={reload} />}</div>;

  const computing = items.some((i) => i.kind === 'rule' && !adhoc.has(i.id));
  const editingDef = editing ? defOf(editing) : null;

  return (
    <div className="page wide-page">
      <div className="page-head">
        <h1>{t('Comparisons')}</h1>
        <span className="spacer" />
        {/* What is compared, in the head at the left of Save analysis (moved up, to its left): the
            segments and runs added, each named, edited, saved or taken away. */}
        {items.length > 0 && (
          <div className="items-bar head-items" role="group" aria-label={t('What is compared')}>
            {items.map((i) => (
              <span key={i.id} className="item-chip">
                <ItemKey shape={shape(i)} color={color(i)} />
                <span>{label(i)}</span>
                {i.kind === 'rule' && <button className="item-save" title={t('Keep this segment in the folder: it stays in the list and can be compared A/B')} disabled={!!busy} onClick={() => saveItem(i)}>{t('Save')}</button>}
                {i.kind !== 'run' && <EditButton small name={label(i)} disabled={!!busy} onClick={() => setEditing(i)} />}
                <button className="item-remove" aria-label={t('Remove {name}', { name: label(i) })} onClick={() => setItems(items.filter((x) => x.id !== i.id))}>×</button>
              </span>
            ))}
            {items.length >= MAX_ITEMS && <span className="muted small">{t('Up to {n} at once.', { n: MAX_ITEMS })}</span>}
          </div>
        )}
        {busy && <span className="chip">⟳ {busy}…</span>}
        <SavedAnalyses folder={folder} query={params.toString()} labels={items.map(label)} hasItems={items.length > 0} onOpen={(q) => router.replace(`/compare${q ? `?${q}` : ''}`)} />
        {/* There as soon as anything is compared, usable once a segment is: the head's chips never move (Core Web Vitals). */}
        {items.length > 0 && <button className="btn" disabled={!blocks.length} onClick={exportCsv}>{t('Export CSV')}</button>}
        {/* At the right of the head, as New segment on Segments (Add segment or run on the right, the same as there). */}
        <button className="btn primary" disabled={items.length >= MAX_ITEMS || !!busy} onClick={() => setAdding(true)}>{t('+ Add segment or run')}</button>
      </div>
      <ComparisonsTabs tab="comparisons" />

      {outdated && (
        <div className="banner warn">
          {t('These results were computed by an older version of the app, so some metrics (such as efficiency) are missing.')} <Link href="/">{t('Recompute on the Runs screen')}</Link> {t('to bring them up to date.')}
        </div>
      )}

      {lost.length > 0 && (
        <div className="banner warn" role="status">
          {[
            [lost.filter((i) => i.kind === 'block').length, (n: number) => tn(n, 'A segment of this comparison was deleted: it is left out.', '{n} segments of this comparison were deleted: they are left out.')] as const,
            [lost.filter((i) => i.kind === 'run').length, (n: number) => tn(n, 'A run of this comparison is not there any more: it is left out.', '{n} runs of this comparison are not there any more: they are left out.')] as const,
            [lost.filter((i) => i.kind === 'rule').length, (n: number) => tn(n, 'A segment of this comparison was never saved and is known only in the tab it was made in: it is left out.', '{n} segments of this comparison were never saved and are known only in the tab they were made in: they are left out.')] as const,
          ].filter(([n]) => n > 0).map(([n, say]) => say(n)).join(' ')}
        </div>
      )}

      {/* No analysis chosen: no tabs to show nothing; the analyses saved, then a start. */}
      {!items.length && (
        <div className="analysis-empty">
          {finding && <div className="card empty" role="status">{finding}</div>}
          {!similar && (
            <>
              {/* The analyses saved; none: one line (the head's button starts one, its list makes a new segment too, so the two buttons differ). */}
              <SavedList folder={folder} onOpen={(q) => router.replace(`/compare${q ? `?${q}` : ''}`)}
                empty={<p className="muted analysis-start">{t('Start a comparison with + Add segment or run.')}</p>} />
            </>
          )}
        </div>
      )}

      {items.length > 0 && <>
        {/* The progress stands in a row of its own, which keeps its height: nothing below moves (Core Web Vitals). */}
        {progress && (
          <div className="tabs-row">
            <span className="tabs-progress" role="status" aria-label={progress.total ? t('Reading the runs: {done} of {total}', { done: progress.done, total: progress.total }) : t('Reading the runs: {done} of all', { done: progress.done })}>
              <span className="progress"><span style={{ width: progress.total ? `${(100 * progress.done) / progress.total}%` : '3%' }} /></span>
              {/* No count that changes as it goes: a text that changes its width moves (layout shift 0); the bar shows how far, the label says it. */}
              <span className="muted small" aria-hidden="true">{t('Reading the runs…')}</span>
            </span>
          </div>
        )}
        {/* The kinds of view as the screen's tabs over the card, as Performance's (the three buttons laid out
            horizontally over the charts). */}
        <div className="view-row">
          <ChartKindSwitch vertical={false} kind={kind} onKind={setKind} timeName={t('Over time')} off={ANALYSIS_VIEWS.filter((k) => !views.includes(k))} />
          {/* The open analysis's description, beside its views (analyses carry a description). */}
          {openedAbout && <p className="analysis-about muted small">{openedAbout}</p>}
        </div>
        <div className="analysis-panel">
          {finding && <div className="card empty" role="status">{finding}</div>}
          {/* One card, its views at its left (switches between the kinds of view, instead of Trends and Efforts A/B). */}
          <Expandable className="card chart pin-host compare-card" title={t('Comparisons')}>
            <PinButton folder={folder} kind="compare" target={pinQuery} name={(kind === 'dist' ? t('Distribution · {items}', { items: items.map(label).join(', ') }) : kind === 'rel' ? t('Relation · {items}', { items: items.map(label).join(', ') }) : t('Over time · {items}', { items: items.map(label).join(', ') }))} />
            <CompareViews items={viewItems} metrics={metrics} onToggleMetric={toggleMetric} axes={axes} onAxes={setAxes} kind={kind} onSwap={swap} evened={corrected} onEvened={setCorrected}
              seriesBy={seriesBy} onSeriesBy={(s) => setParam('series', s === 'item' ? null : s, 'cut')} seriesItem={link.of} onSeriesItem={(id) => setParam('si', id, 'cut')}
              cut={cut} onCut={(v) => setParam('cut', v === null ? null : String(v))} runs={runRows}
              by={by} onBy={(a) => setParam('agg', a === 'effort' ? null : a)} bins={bins} onBins={(b) => setParam('bins', b === null ? null : String(b))}
              effortsOf={effortsOf} instanceOf={instanceOf} markers={markers} domain={domain} join={joinPoints} fit={trendLine} computing={computing} />
          </Expandable>
        </div>
      </>}

      {adding && <AddDialog defs={defs} recs={recs} runs={runs} items={items} allRuns={ALL_RUNS}
        onAdd={(kind, id) => { setItems(addItem(items, kind, id)); setAdding(false); }} onAccept={acceptSuggestion} onDismiss={dismissSuggestion} onClose={() => setAdding(false)} />}
      {editing && editingDef && <BlockSheet def={editingDef} kept={editing.kind === 'block'} options={options} handle={handle} onClose={() => setEditing(null)} onSave={(d) => saveEdited(editing, d)} onDelete={(d) => deleteBlock(editing, d)} />}
    </div>
  );
}
