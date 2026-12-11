'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { EditButton, EditDialog, ReadError, useDataVersion } from '@/components';
import { ADDITIVE, columnOrder, periodStart, pivot, type Fact, type PeriodBy, type PivotNode } from '@/lib/analysis';
import { runInWorker, useLocale, useOpenFolder } from '@/lib/client';
import { PATHS, readJson } from '@/lib/fs';
import { number, signOf, t, tn } from '@/lib/i18n';
import { dayOfTime, type IndexedRun, type RunsIndex } from '@/lib/kernel';
import { criticalByRun, formSeries, markersOverTime, summariesCurrent, vdotOverTime, type LoadSummary } from '@/lib/load';
import { LOAD_MODELS, readSettings, valuesAtOf, type SettingsFile } from '@/lib/settings';
import { TimeChart, type TimeSeries } from '../performance/TimeChart';
import type { BuilderOptions } from '../segments/RuleBuilder';
import { axisDefs, axisName, isFiltered, keeps, parseFilter, type ShownAxis } from './axes';
import { PivotFields, valueName, type PivotConfig } from './Fields';
import { SavedPivotList, SavedPivots } from './Saved';
import { AGGREGATE_NAMES, DEFAULT_VALUES, parseValues, valueId, valueText, type MarkersWeek, type ModelThreshold, type Sources } from './measures';

/** The periods the chart shows, the latest: a year of weeks, five years of months, every year. */
const CHARTED: Record<string, number> = { week: 52, month: 60, year: Infinity };
const PERIOD_KEYS: string[] = ['week', 'month', 'year'];
/** The most series the chart draws: a colour each. */
const MAX_SERIES = 6;
// i18n-ignore: colours, not texts
const COLORS = Array.from({ length: MAX_SERIES }, (_, i) => `var(--series-${i + 1})`);

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const noon = (day: string) => new Date(`${day}T12:00:00`);
/** The levels a link holds (rows=year,month), each once. */
const levelsOf = (text: string | null): string[] => [...new Set((text ?? '').split(',').filter(Boolean))];

interface Data {
  runs: RunsIndex['runs'];
  settings: SettingsFile;
}

/**
 * Analysis (requirement "Analysis as a pivot"): a pivot of the runner's training. The runner sets its
 * four fields: the rows and the columns, each a hierarchy of levels (a level of time, or a dimension of
 * the runs: the shoes, the workout type, a kind of tag…), the values (a measure of the runs, of the Log
 * or of the load model by an aggregate) and the filter (the dates, and the runs by their dimensions).
 * Each group of rows folds, its subtotal on its own row; each group of columns has its subtotal after
 * its members; the total of all closes both. A value is charted over time when the top level of the
 * rows is periods, a series a member of the top level of the columns. All but what is folded lives in
 * the link (rows=, cols=, values=, col=, filter=).
 */
export function Analysis() {
  const params = useSearchParams();
  const router = useRouter();
  const { folder, handle } = useOpenFolder();
  const version = useDataVersion();
  useLocale();
  const [data, setData] = useState<Data | null>(null);
  const [options, setOptions] = useState<BuilderOptions | null>(null);
  /** the runs' summaries (their best efforts), read once a value of Capacity asks for them */
  const [summaries, setSummaries] = useState<Record<string, LoadSummary> | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  /** the groups of rows folded, by their keys */
  const [folded, setFolded] = useState<Set<string>>(new Set());
  /**
   * The table's height as it was before a fold, held while the pointer stays on the table: folded, the page
   * would grow shorter, the browser scroll it up, and the button clicked move from under the pointer.
   */
  const [hold, setHold] = useState<number | null>(null);
  const tableBox = useRef<HTMLElement>(null);
  const fold = (change: (f: Set<string>) => Set<string>) => {
    if (tableBox.current) setHold(tableBox.current.offsetHeight);
    setFolded(change);
  };
  /** the pivot as its editor changes it, before Save; null with the editor closed */
  const [editing, setEditing] = useState<PivotConfig | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([readJson<RunsIndex>(folder, PATHS.runsIndex), readSettings(folder)])
      .then(([index, settings]) => {
        if (!live) return;
        const runs = index?.runs ?? [];
        setData({ runs, settings });
        setSummaries(null);
        // What the runs offer to split and filter by: the runner's names of the kinds of tag, the ranges held.
        import('../segments/options').then((m) => m.builderOptions(folder, runs)).then((o) => { if (live) setOptions(o); }).catch(() => undefined);
      })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [folder, version, again]);

  const today = localDay(new Date());
  const listed = params.get('values');
  const values = useMemo(() => parseValues(listed) ?? DEFAULT_VALUES, [listed]);
  const needsSummaries = values.some((v) => v.measure.efforts);
  const summariesRead = summaries !== null;
  useEffect(() => {
    if (!needsSummaries || summariesRead || !data) return;
    let live = true;
    (async () => {
      const read = () => readJson<{ version?: number; algorithmVersion?: number; runs: Record<string, LoadSummary> }>(folder, PATHS.loadSummaries);
      let file = await read();
      // Summaries of an earlier version are built again once, in the Processing Worker, as Performance does.
      if (data.runs.length && !summariesCurrent(file)) {
        await runInWorker('context', handle);
        file = await read();
      }
      if (live) setSummaries(file?.runs ?? {});
    })().catch(() => { if (live) setSummaries({}); });
    return () => { live = false; };
  }, [needsSummaries, summariesRead, data, folder, handle]);
  const filterText = params.get('filter');
  const filter = useMemo(() => parseFilter(filterText), [filterText]);
  const defs = useMemo(() => axisDefs(options), [options]);
  const rowsText = params.get('rows');
  const colsText = params.get('cols');
  // i18n-ignore: the axis's key, not a text
  const rowKeys = useMemo(() => (rowsText === null ? ['week'] : levelsOf(rowsText).filter((k) => defs.some((d) => d.key === k))), [rowsText, defs]);
  const colKeys = useMemo(() => levelsOf(colsText).filter((k) => defs.some((d) => d.key === k) && !rowKeys.includes(k)), [colsText, rowKeys, defs]);
  // A new hierarchy of rows opens unfolded.
  useEffect(() => { setFolded(new Set()); setHold(null); }, [rowKeys]);

  const sources = useMemo((): Sources | null => {
    if (!data) return null;
    const { runs, settings } = data;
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
          const speed = criticalByRun(runs, summaries, 'speed');
          const power = criticalByRun(runs, summaries, 'power');
          // A run whose day holds no value of the Log: the model's, as the load model takes it there.
          const ofRuns = (by: Record<string, number | null>, held: (r: IndexedRun) => number | null, as: (v: number) => number) => runs.flatMap((r) => {
            const v = by[r.id];
            return held(r) === null && typeof v === 'number' && v > 0 ? [{ day: dayOfTime(r.startTime), value: as(v), run: r }] : [];
          });
          thresholds = {
            thresholdPace: ofRuns(speed, (r) => at(r.startTime).thresholdPace, (v) => 1000 / v),
            thresholdPower: ofRuns(power, (r) => at(r.startTime).thresholdPower, (v) => v),
          };
        }
        return thresholds;
      },
    };
  }, [data, summaries, today]);

  const table = useMemo(() => {
    if (!sources) return null;
    const byMeasure = new Map(values.map((v) => [v.measure.key, v.measure.facts(sources).filter((f) => f.day <= today && keeps(filter, f))]));
    const all = [...byMeasure.values()].flat();
    const context = { facts: all, today, options };
    const build = (k: string) => defs.find((d) => d.key === k)!.build(context);
    const rowAxes = rowKeys.map(build);
    const colAxes = colKeys.map(build);
    const result = pivot(values.map((v) => ({ facts: byMeasure.get(v.measure.key)!, aggregate: v.aggregate })), rowAxes, colAxes, today);
    return { rowAxes, colAxes, result, empty: !all.length };
  }, [sources, values, filter, defs, rowKeys, colKeys, today, options]);

  // The link as last written: changes made one after another before the screen follows the link (a click
  // each) build on each other, none on a link already replaced.
  const latest = useRef(params.toString());
  useEffect(() => { latest.current = params.toString(); }, [params]);
  const set = (changes: Record<string, string | null>) => {
    const q = new URLSearchParams(latest.current);
    for (const [k, v] of Object.entries(changes)) { if (v === null) q.delete(k); else q.set(k, v); }
    const s = q.toString();
    latest.current = s;
    router.replace(`/statistics${s ? `?${s}` : ''}`);
  };
  /** The pivot as the link sets it, and its editor's draft while the pencil's dialog is open. */
  const config: PivotConfig = { rows: rowKeys, cols: colKeys, values, filter };
  const sameValues = (vs: { measure: { key: string }; aggregate: string }[]) => vs.map((v) => `${v.measure.key}.${v.aggregate}`).join(',') === DEFAULT_VALUES.map(valueId).join(',');
  /** Writes a pivot into the link: its rows always (a link with none is the list of the saved ones), the rest when not as a new one opens. */
  const apply = (c: PivotConfig) => set({
    rows: c.rows.join(','),
    cols: c.cols.length ? c.cols.join(',') : null,
    values: sameValues(c.values) ? null : c.values.map(valueId).join(','),
    filter: isFiltered(c.filter) ? JSON.stringify(c.filter) : null,
  });

  /** A node's member in words, by the axis of its level. */
  const labelOf = (axes: ShownAxis[], n: PivotNode) => (n.depth < 0 ? t('Overall') : axes[n.depth].label(n.path[n.depth]));
  const thisPeriod = (axes: ShownAxis[], n: PivotNode) => n.depth >= 0 && PERIOD_KEYS.includes(axes[n.depth].key) && n.path[n.depth] === periodStart(today, axes[n.depth].key as PeriodBy);
  /** A node's children as the rows show them: periods newest first, any other member in its own order. */
  const rowChildren = (axes: ShownAxis[], n: PivotNode) => (n.children.length && PERIOD_KEYS.includes(axes[n.depth + 1].key) ? [...n.children].reverse() : n.children);

  const exportCsv = () => {
    if (!table) return;
    const { rowAxes, colAxes, result } = table;
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const num = (x: number | null) => (x === null ? '' : String(Math.round(x * 100) / 100));
    const cols = columnOrder(result.cols);
    // i18n-ignore: the head of the CSV file, in English as its other columns
    const colName = (c: PivotNode) => (c.depth < 0 ? (colAxes.length ? 'Overall' : '') : c.path.map((m, l) => colAxes[l].label(m)).join(' / ') + (c.children.length ? ' total' : ''));
    const head = [...rowAxes.map((a) => a.key), ...cols.flatMap((c) => values.map((v) => `${colName(c)}${colName(c) ? ' ' : ''}${valueId(v)}`.trim()))];
    const lines: string[] = [];
    const walk = (n: PivotNode) => {
      for (const c of n.children) {
        const labels = rowAxes.map((a, l) => (l < c.path.length ? a.label(c.path[l]) : ''));
        lines.push([...labels, ...cols.flatMap((col) => values.map((_, vi) => num(result.cell(vi, c, col))))].map(esc).join(','));
        walk(c);
      }
    };
    walk(result.rows);
    lines.push(['Overall', ...rowAxes.slice(1).map(() => ''), ...cols.flatMap((col) => values.map((_, vi) => num(result.cell(vi, result.rows, col))))].map(esc).join(','));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([[head.map(esc).join(','), ...lines].join('\n') + '\n'], { type: 'text/csv' }));
    a.download = `analysis-${rowKeys.join('-') || 'all'}${colKeys.length ? `-by-${colKeys.join('-')}` : ''}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // The pivot in a few words: its first values, by its levels of rows, across those of the columns; the name a new saved pivot is offered.
  const namesOf = (keys: string[]) => keys.map((k) => { const d = defs.find((x) => x.key === k); return d ? axisName(d, options) : k; }).join(' › ');
  const levelNames = namesOf(rowKeys);
  const offered = values.length ? `${values.slice(0, 2).map(valueName).join(', ')}${values.length > 2 ? '…' : ''}${levelNames ? ` · ${t('by {axis}', { axis: levelNames })}` : ''}` : t('Pivot');
  const summary = `${offered}${colKeys.length ? ` × ${namesOf(colKeys)}` : ''}`;

  // The pivot as a chip at the left of the head (as Compare's items): its pencil opens the editor of its four fields, × closes it for the list of the saved ones.
  const chip = (
    <span className="item-chip pivot-chip">
      <span title={summary}>{summary}</span>
      {isFiltered(filter) && <span className="chip small">{t('Filtered')}</span>}
      <EditButton small name={summary} onClick={() => setEditing(config)} />
      <button type="button" className="item-remove" aria-label={t('Close the pivot')} onClick={() => { latest.current = ''; router.replace('/statistics'); }}>×</button>
    </span>
  );

  const head = (
    <div className="page-head">
      <div>
        <div className="eyebrow">{t('Your training as a pivot: rows, columns, values and a filter')}</div>
        <h1>{t('Statistics')}</h1>
      </div>
      <span className="spacer" />
      {chip}
      <SavedPivots folder={folder} query={params.toString()} offered={offered} onOpen={(q) => { latest.current = q; router.replace(`/statistics${q ? `?${q}` : ''}`); }} />
      {table && !table.empty && <button className="btn" onClick={exportCsv}>{t('Export CSV')}</button>}
    </div>
  );

  // The editor of the pivot (the app's one editor: a dialog in the middle, nothing changed before Save).
  const fields = editing && data && (
    <EditDialog kind="analysis" kindLabel={t('Pivot')} title={params.toString() ? summary : t('New pivot')} wide onCancel={() => setEditing(null)} onSave={() => { apply(editing); setEditing(null); }}>
      <PivotFields config={editing} defs={defs} options={options} runs={data.runs} onChange={(change) => setEditing((c) => (c ? change(c) : c))} />
    </EditDialog>
  );

  // No pivot in the link: the saved ones, each opened by its row, and a new one started (as Compare opens).
  if (!params.toString()) {
    const levels = (query: string) => {
      const q = new URLSearchParams(query);
      return { rows: namesOf(q.get('rows') === null ? ['week'] : levelsOf(q.get('rows'))), cols: namesOf(levelsOf(q.get('cols'))) };
    };
    return (
      <div className="page wide-page">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t('Your training as a pivot: rows, columns, values and a filter')}</div>
            <h1>{t('Statistics')}</h1>
          </div>
          <span className="spacer" />
          {/* A new pivot opens in its editor at once, by week with no value yet (the runner's wish): Save shows it, Cancel stays on the list. */}
          <button type="button" className="btn primary" disabled={!data} onClick={() => setEditing({ ...config, values: [] })}>{t('+ New pivot')}</button>
        </div>
        {fields}
        <SavedPivotList folder={folder} levels={levels} onOpen={(q) => { latest.current = q; router.replace(`/statistics${q ? `?${q}` : ''}`); }}
          empty={<p className="muted analysis-start">{t('Start with + New pivot.')}</p>} />
      </div>
    );
  }

  if (failed && !data) return <div className="page wide-page">{head}<ReadError onRetry={() => { setFailed(false); setAgain((n) => n + 1); }} /></div>;
  if (!table || !sources || !data) return <div className="page wide-page">{head}<div className="card chart muted small" style={{ padding: 18 }} role="status">{t('Reading the runs…')}</div></div>;

  const { rowAxes, colAxes, result } = table;

  if (table.empty || !values.length) {
    return (
      <div className="page wide-page">{head}{fields}
        <div className="card empty">{!values.length ? t('Add a value to see it in the pivot.') : isFiltered(filter) ? t('Nothing passes the filter.') : t('Nothing to show yet: the pivot fills once there is a run or a measurement.')}</div>
      </div>
    );
  }

  // The value charted: chosen from a head of the table, the load's sum at first.
  const charted = Math.max(0, values.findIndex((v) => valueId(v) === (params.get('col') ?? 'load.sum')));
  const cv = values[charted];
  // The chart's time: the finest level of periods of the rows (in a year › month, the months); none, no chart.
  const timeLevel = rowAxes.map((a) => PERIOD_KEYS.includes(a.key)).lastIndexOf(true);
  const chartable = timeLevel >= 0;
  // Values of a day have no member of a dimension of the runs: said under the table when it is split so.
  const dayValues = values.filter((v) => v.measure.group !== 'runs');
  const byRuns = [...rowKeys, ...colKeys].some((k) => defs.find((d) => d.key === k)?.group === 'runs');

  const chart = (() => {
    if (!chartable) return null;
    const timeKey = rowAxes[timeLevel].key;
    // The other levels of the rows make the series (the shoes in shoes › month); other levels of periods
    // (the year above its months) say nothing the time does not. With none, the columns' top level does.
    const seriesLevels = rowAxes.map((a, l) => l).filter((l) => l !== timeLevel && !PERIOD_KEYS.includes(rowAxes[l].key));
    const depth = Math.max(timeLevel, ...seriesLevels);
    const nodes: PivotNode[] = [];
    const collect = (n: PivotNode) => { if (n.depth === depth) nodes.push(n); else n.children.forEach(collect); };
    collect(result.rows);
    const byRows = seriesLevels.length > 0;
    const tops = byRows ? [] : result.cols.children;
    const colsOf = tops.length ? tops : [result.cols];
    /** Each series: its key, its name, and its value in each period. */
    const lines = new Map<string, { label: string; at: Map<string, number | null> }>();
    for (const n of nodes) {
      for (const c of colsOf) {
        const key = byRows ? seriesLevels.map((l) => n.path[l]).join('\u001f') : c.key;
        const label = byRows ? seriesLevels.map((l) => rowAxes[l].label(n.path[l])).join(' · ') : c.depth < 0 ? valueName(cv) : labelOf(colAxes, c);
        const line = lines.get(key) ?? { label, at: new Map() };
        line.at.set(n.path[timeLevel], result.cell(charted, n, c));
        lines.set(key, line);
      }
    }
    const periods = [...new Set(nodes.map((n) => n.path[timeLevel]))].sort();
    const shown = periods.slice(Math.max(0, periods.length - CHARTED[timeKey]));
    const times = shown.map((m) => noon(m).getTime());
    const name = valueName(cv);
    const bars = ADDITIVE.includes(cv.aggregate) || cv.aggregate === 'change';
    // The largest series, as many as there are colours, in their order.
    const all = [...lines.entries()].map(([key, l], i) => ({ key, i, label: l.label, values: shown.map((m) => l.at.get(m) ?? null) }));
    const kept = all.map((x) => ({ ...x, size: x.values.reduce((a: number, v) => a + Math.abs(v ?? 0), 0) })).sort((a, b) => b.size - a.size).slice(0, MAX_SERIES).sort((a, b) => a.i - b.i);
    const many = kept.length > 1;
    const series: TimeSeries[] = kept.map((x, k) => ({
      key: x.key || valueId(cv), label: x.label, color: COLORS[k], kind: bars ? 'bar' : 'line', values: x.values,
      stack: bars && many && cv.aggregate !== 'change' ? 'all' : undefined, marks: bars ? undefined : x.values.map((v) => v !== null),
    }));
    const splitBy = byRows ? seriesLevels.map((l) => rowAxes[l].name).join(' · ') : colAxes[0]?.name;
    const span = timeKey === 'year' ? t('Every year') : timeKey === 'week' ? tn(times.length, 'The last {n} week', 'The last {n} weeks') : tn(times.length, 'The last {n} month', 'The last {n} months');
    return (
      <section className="card chart pivot-chart" aria-label={name}>
        <h3 className="chart-title">{name}{splitBy ? ` · ${t('by {axis}', { axis: splitBy })}` : ''} <span className="muted small">· {span}{all.length > MAX_SERIES ? ` · ${t('the {n} largest of {all}', { n: MAX_SERIES, all: all.length })}` : ''}</span></h3>
        <TimeChart label={name} times={times} zero={bars} invert={cv.measure.invert && cv.aggregate !== 'change'} series={series}
          format={(v) => valueText(cv, v, sources)}
          tick={(v, _s, d) => (cv.aggregate === 'count' ? number(v, d) : cv.aggregate === 'change' ? `${signOf(v, d)}${cv.measure.tick(Math.abs(v), d)}` : cv.measure.tick(v, d))} />
      </section>
    );
  })();

  // The columns in the table's order: each group's members, then its subtotal; the total of all last.
  const cols = columnOrder(result.cols);
  const V = values.length;
  const n = colAxes.length;
  const headRows = n + (V > 1 || n === 0 ? 1 : 0);
  /** How many columns of the table a node of the columns spans, its subtotal included. */
  const width = (c: PivotNode): number => (c.children.length ? c.children.reduce((a, x) => a + width(x), 0) + V : V);
  const text = (vi: number, x: number | null) => (x === null ? '–' : valueText(values[vi], x, sources));
  // A count or a sum of nothing (no run of those shoes that month): a dash, as a mean of nothing, not a 0.
  const additive = values.map((v) => ADDITIVE.includes(v.aggregate));
  const cell = (vi: number, r: PivotNode, c: PivotNode, className: string) => {
    const x = result.cell(vi, r, c);
    const quiet = x === null || (additive[vi] && x === 0);
    return <td key={`${c.key}|${vi}`} className={`num${className}${quiet ? ' pivot-quiet' : ''}`}>{quiet ? '–' : text(vi, x)}</td>;
  };
  const valueHead = (vi: number, key: string, total: boolean) => {
    const content = <>{t(values[vi].measure.name)} <small>{t(AGGREGATE_NAMES[values[vi].aggregate])}</small></>;
    return (
      <th key={key} scope="col" className={`num${vi === charted && chartable ? ' on' : ''}${total ? ' pivot-total' : ''}`}>
        {chartable
          ? <button type="button" className="col-pick" aria-pressed={vi === charted} title={t('Chart this value')} onClick={() => set({ col: valueId(values[vi]) })}>{content}</button>
          : <span className="col-pick">{content}</span>}
      </th>
    );
  };
  const memberLabel = (c: PivotNode) => <>{labelOf(colAxes, c)}{thisPeriod(colAxes, c) && <span className="chip small pivot-partial">{t('so far')}</span>}</>;

  // The head: a row a level of the columns (a group over its members, its subtotal beside them down to the
  // values), then a row of the values when there are several.
  const levelRows: ReactNode[][] = Array.from({ length: n }, () => []);
  const headOf = (c: PivotNode) => {
    const l = c.depth;
    if (c.children.length) {
      levelRows[l].push(<th key={c.key} scope="colgroup" colSpan={width(c) - V} className="pivot-member-head">{memberLabel(c)}</th>);
      levelRows[l].push(<th key={`${c.key}|total`} scope="colgroup" colSpan={V} rowSpan={n - l} className="pivot-member-head pivot-total">{t('{name} total', { name: labelOf(colAxes, c) })}</th>);
      c.children.forEach(headOf);
    } else {
      levelRows[l].push(<th key={c.key} scope="colgroup" colSpan={V} className="pivot-member-head">{memberLabel(c)}</th>);
    }
  };
  result.cols.children.forEach(headOf);
  if (n) levelRows[0].push(<th key="overall" scope="colgroup" colSpan={V} rowSpan={n} className="pivot-member-head pivot-total">{t('Overall')}</th>);

  // The body: each group's row with its subtotal, its members under it unless folded.
  const bodyRows: ReactNode[] = [];
  const rowOf = (r: PivotNode, i: number) => {
    const group = r.children.length > 0;
    const open = group && !folded.has(r.key);
    const label = labelOf(rowAxes, r);
    bodyRows.push(
      <tr key={r.key} className={group ? 'pivot-group' : i % 2 ? 'pivot-odd' : undefined}>
        <th scope="row" className="pivot-row-head" style={{ paddingLeft: 20 + r.depth * 20 }}>
          <span className="pivot-row-label">
          {group
            ? <button type="button" className="pivot-fold" aria-expanded={open} aria-label={open ? t('Fold {name}', { name: label }) : t('Unfold {name}', { name: label })}
                onClick={() => fold((f) => { const next = new Set(f); if (next.has(r.key)) next.delete(r.key); else next.add(r.key); return next; })}>{open ? '▾' : '▸'}</button>
            : rowAxes.length > 1 && <span className="pivot-fold-space" />}
          {label}{thisPeriod(rowAxes, r) && <span className="chip small pivot-partial">{t('so far')}</span>}
          </span>
        </th>
        {cols.flatMap((c) => values.map((_, vi) => cell(vi, r, c, `${(c.depth < 0 && n) || c.children.length ? ' pivot-total' : ''}${!n && vi === charted && chartable ? ' on' : ''}`)))}
      </tr>,
    );
    if (open) rowChildren(rowAxes, r).forEach((x, k) => rowOf(x, k));
  };
  rowChildren(rowAxes, result.rows).forEach((x, k) => rowOf(x, k));
  // Fold or unfold every group of the rows at once.
  const groups: string[] = [];
  const collect = (r: PivotNode) => { if (r.children.length && r.depth >= 0) groups.push(r.key); r.children.forEach(collect); };
  collect(result.rows);
  const single = n > 0 && V === 1 ? valueName(values[0]) : null;

  return (
    <div className="page wide-page">
      {head}
      {fields}
      {chart}
      <section ref={tableBox} className="card pivot-table" aria-label={t('The pivot')} style={hold ? { minHeight: hold } : undefined} onMouseLeave={() => setHold(null)}>
        {(groups.length > 0 || single) && (
          // Above the table: its one value when the columns split it (the heads then name the members), and the folding of all its groups.
          <div className="pivot-table-tools">
            {single && <span className="pivot-table-title">{single}</span>}
            <span className="spacer" />
            {groups.length > 0 && <>
              <button type="button" className="link-button small" onClick={() => fold(() => new Set(groups))}>{t('Fold all')}</button>
              <button type="button" className="link-button small" onClick={() => fold(() => new Set())}>{t('Unfold all')}</button>
            </>}
          </div>
        )}
        <table className="data">
          {single && <caption className="sr-only">{single}</caption>}
          <thead>
            {n > 0 && levelRows.map((cells, l) => (
              <tr key={l}>
                {l === 0 && <th scope="col" rowSpan={headRows}>{rowAxes.map((a) => a.name).join(' › ')}</th>}
                {cells}
              </tr>
            ))}
            {(V > 1 || n === 0) && (
              <tr>
                {n === 0 && <th scope="col">{rowAxes.map((a) => a.name).join(' › ')}</th>}
                {cols.map((c) => <Fragment key={c.key || 'all'}>{values.map((_, vi) => valueHead(vi, `${c.key}|${vi}`, n > 0 && (c.depth < 0 || c.children.length > 0)))}</Fragment>)}
              </tr>
            )}
          </thead>
          <tbody>{bodyRows}</tbody>
          <tfoot>
            <tr className="pivot-total">
              <th scope="row">{t('Overall')}</th>
              {cols.flatMap((c) => values.map((_, vi) => <td key={`${c.key}|${vi}`} className="num">{text(vi, result.cell(vi, result.rows, c))}</td>))}
            </tr>
          </tfoot>
        </table>
      </section>
      {byRuns && dayValues.length > 0 && <p className="muted small pivot-note">{t('{values}: values of a day, not of a run; they split by time only.', { values: dayValues.map(valueName).join(', ') })}</p>}
    </div>
  );
}
