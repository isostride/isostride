'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { GroupDistribution, GroupHeatmap, OverTimeChart, RunRelation, SLOT_COLORS, useMetrics, type ChartKind, type DistBand, type Marker, type OverTimeGroup, type RelationGroup } from '@/components';
import type { BlockInstance, BlockMetric } from '@/lib/blocks';
import { AGGREGATES, BELOW, OTHER, aggregate, binWidthOf, contextFieldsOf, cutOf, fieldKey, fieldLabel, fieldValue, isRange, parseRange, rangeText, seriesByValue, splitName, splitOf, trendOf, type Aggregate, type ContextField, type RunRows, type SeriesEffort, type SeriesPoint } from '@/lib/compare';
import { useOpenFolder } from '@/lib/client';
import { readRunTags, tagKindsOf } from '@/lib/gear';
import { DEFAULT_HEAT, SCREENS_CHANGED, readScreens, readSettings, type HeatScale } from '@/lib/settings';
import { msg, t, tn } from '@/lib/i18n';
import { runHref } from './links';

/** Six colours of series: the four of the items, then two more. */
const COLORS = [...SLOT_COLORS, 'var(--series-5)', 'var(--series-6)'];
const SHAPES: OverTimeGroup['shape'][] = ['circle', 'square', 'triangle', 'diamond'];
/** The resolutions of a distribution offered: its bins. */
export const BINS = [10, 20, 40];
const AGG_NAMES: Record<Aggregate, string> = { effort: msg('Each effort'), run: msg('Each run'), week: msg('Each week'), month: msg('Each month') };

/** An item of Compare as the views take it: its segment's id (null for a run), its name, colour and shape. */
export interface ViewItem {
  id: string;
  defId: string | null;
  label: string;
  color: string;
  shape: OverTimeGroup['shape'];
}

/**
 * The metrics of the axes of a distribution and of a relation (the runner's "przesun wybor metryk pod konkretne widoki ... w
 * distribution na osie ... przycisk przy osi x i y z wyborami ... tak samo x-y", the y of a distribution a second metric):
 * dx and dy (none: the share of the efforts, a histogram; one: a heatmap), rx and ry.
 */
export interface ViewAxes {
  dx: string;
  dy: string | null;
  rx: string | null;
  ry: string;
}

/** What the series are: the items (the segments and runs added), or the values of a field of one segment's efforts. */
export type SeriesBy = 'item' | ContextField;

/**
 * Compare's views of the segments' efforts (the runner's "w compare chce uzyc tego samego co zrobilem dla runa ... zamiast trends,
 * efforts a/b ... przelaczniki roznych wizualizacji"): over the dates, each metric's distribution, one metric against another, the
 * kinds as icons at the left. Their series and what a point is (the runner's "series i aggregated by", answered: no verdict, every
 * view aggregated, up to 6 series and the rest "other"): the items, or each value of a field of the context of one segment's
 * efforts (shoes, sensor, watch, tags); each effort, each run, each week or each month a point, its metrics' means.
 */
export function CompareViews({ items, metrics, onToggleMetric, axes, onAxes, kind, seriesBy, onSeriesBy, seriesItem, onSeriesItem, cut, onCut, runs, by, onBy, bins, onBins, onSwap, evened, onEvened, effortsOf, instanceOf, markers, domain, join, fit, computing }: {
  items: ViewItem[];
  /** the metrics of Over time, a chart each */
  metrics: BlockMetric[];
  onToggleMetric: (k: BlockMetric) => void;
  axes: ViewAxes;
  onAxes: (next: Partial<ViewAxes>) => void;
  kind: ChartKind;
  seriesBy: SeriesBy;
  onSeriesBy: (s: SeriesBy) => void;
  /** the segment whose efforts a field makes series of */
  seriesItem: string | null;
  onSeriesItem: (id: string) => void;
  /** where a dimension of numbers splits the efforts in two; at the runs' median when null */
  cut: number | null;
  onCut: (v: number | null) => void;
  /** the runs' rows of the index: their dimensions as they are now, the Log's values of their day with them */
  runs?: RunRows;
  by: Aggregate;
  onBy: (a: Aggregate) => void;
  /** the distribution's bins (its resolution); by the number of efforts when null */
  bins: number | null;
  onBins: (n: number | null) => void;
  /** the relation's two axes swapped */
  onSwap: () => void;
  /** the values evened out to the same pace (over time and in a distribution) */
  evened: boolean;
  onEvened: (on: boolean) => void;
  /** an item's efforts, each metric's value (corrected for pace when chosen) */
  effortsOf: (item: ViewItem) => SeriesEffort[];
  /** the instance of an effort, for its context */
  instanceOf: (id: string) => BlockInstance | undefined;
  markers: Marker[];
  domain?: [number, number];
  join: boolean;
  fit: boolean;
  computing: boolean;
}) {
  const known = useMetrics();
  const view = known.view;
  const { folder } = useOpenFolder();
  // The names of the kinds of tag (the runner's own, the built-in ones renamed), for the series' choice.
  const [kindNames, setKindNames] = useState<Record<string, string>>({});
  useEffect(() => { readRunTags(folder).then((f) => setKindNames(Object.fromEntries(tagKindsOf(f.dictionary).map((k) => [k.id, k.own ?? t(k.name)])))).catch(() => undefined); }, [folder]);
  // The zones of the metrics, for the distribution's bins of the metric's own width (the runner's "domyslna rozdzielczosc jako
  // auto musi brac pod uwage metryke ..... i jej zakres ... mozesz to wziac ze stref").
  const [zones, setZones] = useState<Record<string, number[]>>({});
  useEffect(() => { readSettings(folder).then((s) => setZones(s.zones)).catch(() => undefined); }, [folder]);
  // The widths of a bin the runner set in Settings, Screens, Compare (the runner's "daj do ustawien w settings"); read again on a change.
  const [ownBins, setOwnBins] = useState<Record<string, number>>({});
  // The heatmap's two colours, set there too ("heatmapa powinna byc 2 kolorowa... ustawiana w settingsach").
  const [heat, setHeat] = useState<HeatScale>(DEFAULT_HEAT);
  useEffect(() => {
    const read = () => { readScreens(folder).then((f) => { setOwnBins(f.bins); setHeat(f.heat); }).catch(() => undefined); };
    read();
    window.addEventListener(SCREENS_CHANGED, read);
    return () => window.removeEventListener(SCREENS_CHANGED, read);
  }, [folder]);
  /** The series hidden by a click on their key */
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  // The charts take the height the window leaves under their top (the runner's "wykres ma wypelniac caly ekran").
  const main = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(480);
  useEffect(() => {
    const fitRoom = () => {
      const el = main.current;
      if (!el) return;
      // The note under the charts, the card's foot and the page's margin below them: the page does not scroll.
      setRoom(Math.max(300, Math.round(innerHeight - el.getBoundingClientRect().top - (kind === 'time' ? 184 : kind === 'dist' ? 160 : 156))));
    };
    fitRoom();
    addEventListener('resize', fitRoom);
    const ro = new ResizeObserver(fitRoom);
    if (main.current?.parentElement?.parentElement) ro.observe(main.current.parentElement.parentElement);
    return () => { removeEventListener('resize', fitRoom); ro.disconnect(); };
  }, [kind, metrics.length, seriesBy, axes.dy]);
  const n = Math.max(1, metrics.length);

  // The segments a field can make series of (a run added whole has no context to tell), and their fields with two values or more.
  const segments = items.filter((i) => i.defId !== null);
  const segment = segments.find((i) => i.id === seriesItem) ?? segments[0];
  const segmentEfforts = useMemo(() => (segment ? effortsOf(segment) : []), [segment, effortsOf]);
  const segmentInstances = useMemo(() => segmentEfforts.flatMap((e) => { const i = instanceOf(e.id); return i ? [i] : []; }), [segmentEfforts, instanceOf]);
  // Every dimension of the registry (ADR "OLAP over flat facts") its efforts hold two values of or more.
  const fields = useMemo(() => contextFieldsOf(segmentInstances, runs).filter((f) => new Set(segmentInstances.map((i) => fieldValue(f, i, runs)).filter((v) => v !== null && v !== '')).size >= 2), [segmentInstances, runs]);
  const field = seriesBy !== 'item' && fields.includes(fieldKey(seriesBy)) ? fieldKey(seriesBy) : null;
  // A dimension of numbers splits in two (the runner's "czy moge porownac a i b w zaleznosci od wagi"): at the cut given, else the median.
  const range = !!field && isRange(field);
  const median = useMemo(() => (field && range ? cutOf(field, segmentInstances, runs) : null), [field, range, segmentInstances, runs]);
  const at = range ? cut ?? median : null;

  /** The metrics the view shown takes: Over time's charts, or its axes. */
  const used = useMemo(() => (kind === 'time' ? metrics : kind === 'dist' ? [axes.dx, axes.dy] : [axes.rx, axes.ry]).filter((k): k is string => !!k), [kind, metrics, axes.dx, axes.dy, axes.rx, axes.ry]);
  /** The series: each its key, name, colour, shape and points (gathered as asked). */
  const series = useMemo(() => {
    const raw: { key: string; label: string; efforts: SeriesEffort[]; color?: string; shape?: OverTimeGroup['shape'] }[] = field
      ? seriesByValue(segmentEfforts, (e) => { const i = instanceOf(e.id); return i ? splitOf(field, i, at, runs) : null; })
        // The side below the cut first, whichever holds more: its colour stays as the cut moves.
        .sort((a, b) => (range ? +(b.key === BELOW) - +(a.key === BELOW) : 0))
        .map((s) => ({ key: s.key, label: s.key === OTHER ? t('other') : s.key ? splitName(field, s.key, at, kindNames) : t('not set'), efforts: s.efforts }))
      : items.map((i) => ({ key: i.id, label: i.label, efforts: effortsOf(i), color: i.color, shape: i.shape }));
    // A distribution's values each effort (its choice the histogram's resolution, the runner's "nie zastepuje wartosci ... ale
    // rozdzielczosc histogramu"); the other views' points as gathered.
    const gather: Aggregate = kind === 'dist' ? 'effort' : by;
    return raw.map((s, k) => ({ ...s, color: s.color ?? COLORS[k % COLORS.length], shape: s.shape ?? SHAPES[k % SHAPES.length], points: aggregate(s.efforts, used, gather) }));
  }, [field, range, at, runs, kindNames, segmentEfforts, instanceOf, items, effortsOf, used, by, kind]);
  const shown = series.filter((s) => !hidden.has(s.key));
  const pointName = (k: number) => (by === 'effort' || kind === 'dist' ? tn(k, '{n} effort', '{n} efforts') : by === 'run' ? tn(k, '{n} run', '{n} runs') : by === 'week' ? tn(k, '{n} week', '{n} weeks') : tn(k, '{n} month', '{n} months'));

  // The relation's axes, as chosen at them.
  const [xm, ym] = [axes.rx, axes.ry];
  const relGroups: RelationGroup[] = xm && ym ? shown.map((s) => ({ key: s.key, label: s.label, color: s.color, points: s.points.flatMap((p) => (p.mean[xm] !== null && p.mean[ym] !== null ? [{ x: p.mean[xm]!, y: p.mean[ym]! }] : [])) })) : [];
  /** The run a point opens: an effort's stretch, or a run's whole, when the point is one run. */
  const href = (p: SeriesPoint) => {
    const i = p.efforts.length === 1 ? instanceOf(p.efforts[0].id) : undefined;
    if (i) return runHref(i.runId, i.start, i.end);
    return new Set(p.efforts.map((e) => e.runId)).size === 1 ? runHref(p.efforts[0].runId) : undefined;
  };

  /** A choice of an axis's metric, at the axis: its name, then the metrics (and what it is with none, if it may be none). */
  const axisPick = (axis: 'x' | 'y', value: string | null, onChange: (k: string | null) => void, none?: string, leave?: string | null) => (
    <AxisMenu axis={axis} name={axis === 'x' ? t('X axis') : t('Y axis')} chosen={value ? [value] : ['']} onPick={(k) => onChange(k || null)}
      options={[...(none ? [{ key: '', label: none }] : []), ...known.blockKeys.filter((k) => k !== leave).map((k) => ({ key: k, label: view(k).name }))]} />
  );
  /**
   * How fine a view is, one name in every view (the runner's "aggregated tez zmien na resolution dla spojnosci"), at the card's
   * bottom left ("resolution daj w dolnym lewym rogu"): over time and in a relation what a point is (each effort, run, week or
   * month); in a distribution, its histogram's bins.
   */
  const resolution = kind === 'dist' ? (
    <AxisMenu axis="x" align="left" name={t('Resolution')} chosen={[bins === null ? 'auto' : String(bins)]} onPick={(k) => onBins(k === 'auto' ? null : Number(k))}
      options={[{ key: 'auto', label: t('Auto') }, ...BINS.map((b) => ({ key: String(b), label: t('{n} bins', { n: b }) }))]} />
  ) : (
    <AxisMenu axis="x" align="left" name={t('Resolution')} chosen={[by]} onPick={(k) => onBy(k as Aggregate)} options={AGGREGATES.map((a) => ({ key: a, label: t(AGG_NAMES[a]) }))} />
  );
  /** The values evened out to the same pace, beside the resolution, over time and in a distribution only. */
  const paceEven = <PaceEven on={evened} onChange={onEvened} />;
  const heatAxis = (k: string) => { const v = view(k); return { title: v.name, format: v.fmt, tick: v.tick, minSpan: v.minSpan, invert: v.invert, binWidth: binWidthOf(zones[k], v.minSpan, v.steps, ownBins[k]) }; };

  return (
    <div className="compare-views">
      {/* What a point is, then what the series are with their keys beside them (the runner's "series przenies na prawo od
          aggregated by ... i itemy z series po prawej od przycisku series"): one row. */}
      <div className="toolbar compare-split">
        {/* The series and their keys a section of their own, apart from the aggregation by a line ("rozdziel wizualnie te 2 sekcje"). */}
        <label className="compare-pick compare-series">{t('Series')}
          <select className="select small" value={field ?? 'item'} onChange={(e) => { setHidden(new Set()); onSeriesBy(e.target.value as SeriesBy); }}>
            <option value="item">{t('Segments and runs added')}</option>
            {fields.map((f) => <option key={f} value={f}>{fieldLabel(f, kindNames)}</option>)}
          </select>
        </label>
        {field && segments.length > 1 && (
          <label className="compare-pick">{t('of')}
            <select className="select small" value={segment?.id} onChange={(e) => onSeriesItem(e.target.value)}>
              {segments.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
            </select>
          </label>
        )}
        {range && field && (
          <label className="compare-pick">{t('split at')}
            <input key={field} className="input small cut" aria-label={t('Split at')} size={6} placeholder={median === null ? '' : rangeText(field, median)}
              defaultValue={cut === null ? '' : rangeText(field, cut).split(' ')[0]} onChange={(e) => { setHidden(new Set()); onCut(parseRange(field, e.target.value)); }} />
          </label>
        )}
        {/* Which colour is which, each series hidden or shown by a click (the most 6, the rest "other"). */}
        {series.length > 1 && (
          <span className="compare-keys" role="group" aria-label={t('Series shown')}>
            {series.map((s) => (
              <button key={s.key} type="button" className={`series-key ${hidden.has(s.key) ? 'off' : ''}`} aria-pressed={!hidden.has(s.key)}
                onClick={() => setHidden((h) => { const next = new Set(h); if (next.has(s.key)) next.delete(s.key); else next.add(s.key); return next; })}>
                <i className="key-dot" style={{ background: s.color }} /> {s.label}<span className="muted"> · {pointName(s.points.length)}</span>
              </button>
            ))}
          </span>
        )}
      </div>
      <div className="run-chart-wrap">
        <div ref={main} className="run-chart-main">
          {computing && <div className="chart-loading muted small" style={{ height: room }}>{t('Reading the runs…')}</div>}
          {/* Over time's metrics chosen at its y axis as in the other views, several at once, a chart each (the runner's "w series ...
              zrob tak samo jak w pozostalych .. y series ... mozesz przyjmowac kilka wartosci, wtedy kilka wykresow"). */}
          {kind === 'time' && (
            <div className="axis-pick-row y">
              <AxisMenu axis="y" multi name={t('Y axis')} chosen={metrics} onPick={onToggleMetric} options={known.blockKeys.map((k) => ({ key: k, label: view(k).name }))} />
              {evened && <EvenedMark />}
            </div>
          )}
          {!computing && kind === 'time' && metrics.map((mt, k) => {
            const v = view(mt);
            const groups: OverTimeGroup[] = shown.map((s) => ({
              key: s.key, label: s.label, color: s.color, shape: s.shape,
              points: s.points.flatMap((p) => (p.mean[mt] === null ? [] : [{ t: p.t, v: p.mean[mt]!, instance: p.efforts.length === 1 ? instanceOf(p.efforts[0].id) : undefined, note: by === 'effort' ? undefined : `${pointName(p.n)}${p.sd[mt] !== null ? ` · ± ${v.tick(p.sd[mt]!)}` : ''}`, href: href(p) }])),
              fits: (() => { const f = trendOf(s.points, mt); return f ? [f] : []; })(),
            }));
            return (
              <div key={mt} className="stacked">
                <div className="metric-head" style={{ paddingLeft: 52 }}><span className="metric-title">{v.short}<span className="muted"> · {v.name.replace(/^.*\((.*)\)$/, '$1')}</span></span></div>
                <OverTimeChart title={v.name} groups={groups} format={v.fmt} tick={v.tick} minSpan={v.minSpan} invert={v.invert} markers={markers}
                  domain={domain} join={join} fit={fit} labels={k === 0} height={Math.max(170, Math.floor((room - n * 30) / n))} />
              </div>
            );
          })}
          {!computing && kind === 'time' && <div className="axis-pick-row x">{resolution}{paceEven}</div>}
          {/* What Over time's lines are, under them and drawn with them: nothing moves when they come (Core Web Vitals). */}
          {!computing && kind === 'time' && <div className="chart-note">{t("Thin line: the points in date order. Thick line: the fitted trend through the runs, its band the noise about it (±1 standard deviation of the runs from the line). Click a point to open its run.")}</div>}
          {/* A distribution of the metric at x: none on y (the runner's "nie lepiej dac none?"), a histogram of the efforts' shares; a second metric, a heatmap. */}
          {!computing && kind === 'dist' && (
            <div className="dist-view">
              <div className="axis-pick-row y">{axisPick('y', axes.dy, (k) => onAxes({ dy: k }), t('None'), axes.dx)}{evened && <EvenedMark />}</div>
              {axes.dy ? (
                <GroupHeatmap x={heatAxis(axes.dx)} y={heatAxis(axes.dy)} bins={bins ?? undefined} scale={heat} countText={pointName} height={Math.max(240, room)}
                  groups={shown.map((s) => ({ key: s.key, label: s.label, color: s.color, points: s.points.flatMap((p) => (p.mean[axes.dx] !== null && p.mean[axes.dy!] !== null ? [{ x: p.mean[axes.dx]!, y: p.mean[axes.dy!]! }] : [])) }))} />
              ) : (
                <GroupDistribution heads={false} countText={pointName} bins={bins ?? undefined} bandHeight={Math.max(200, room)} bands={[axes.dx].map((mt): DistBand => {
                  const v = view(mt);
                  return { key: mt, title: v.name, format: v.fmt, tick: v.tick, minSpan: v.minSpan, invert: v.invert, binWidth: binWidthOf(zones[mt], v.minSpan, v.steps, ownBins[mt]),
                    groups: shown.map((s) => ({ key: s.key, label: s.label, color: s.color, values: s.points.flatMap((p) => (p.mean[mt] === null ? [] : [p.mean[mt]!])) })) };
                })} />
              )}
              <div className="axis-pick-row x">{resolution}{paceEven}{axisPick('x', axes.dx, (k) => k && onAxes(k === axes.dy ? { dx: k, dy: axes.dx } : { dx: k }))}</div>
            </div>
          )}
          {!computing && kind === 'rel' && (
            <RunRelation picks={{
              y: axisPick('y', ym, (k) => k && onAxes(k === xm ? { ry: k, rx: ym } : { ry: k })),
              x: <>{resolution}{axisPick('x', xm, (k) => k && onAxes(k === ym ? { rx: k, ry: xm ?? undefined } : { rx: k }))}</>,
            }} metrics={[xm, ym].filter((k): k is string => !!k).map((mt) => { const v = view(mt); return { key: mt, title: v.title, short: v.short, format: v.fmt, tick: v.tick, minSpan: v.minSpan, invert: v.invert, steps: v.steps }; })}
              xKey={xm} yKey={ym} onSwap={onSwap} groups={relGroups} height={Math.max(300, room)} minPerBin={2}
              countText={pointName} about={t('each bin its mean ± SD')} />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * A choice of an axis's metric (the runner's "menu dolne ... kiepsko sie rozwija": the browser's own list, at the window's foot,
 * opened cut and scrolled): a button naming those chosen, opening their list, under the y axis's button, over the x axis's (at the
 * card's foot); one picked closes it; of several (Over time's y: a chart each), each on or off and the last one staying.
 */
function AxisMenu({ axis, name, options, chosen, onPick, multi = false, align = axis === 'x' ? 'right' : 'left' }: { axis: 'x' | 'y'; /** the side its list opens at, under its button or over it */ align?: 'left' | 'right'; name: string; options: { key: string; label: string }[]; chosen: string[]; onPick: (k: string) => void; multi?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const names = chosen.map((k) => options.find((o) => o.key === k)?.label ?? k);
  return (
    <div ref={box} className={`axis-pick ${axis} axis-menu ${align}`}>
      <span className="axis-pick-name">{name}</span>
      <button type="button" className="select small axis-menu-button" aria-haspopup="true" aria-expanded={open} aria-label={`${name}: ${names.join(', ')}`} onClick={() => setOpen((o) => !o)}>
        <span className="axis-menu-names">{names.join(', ')}</span>
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={axis === 'x' ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} /></svg>
      </button>
      {open && (
        <div className="axis-menu-list" role="group" aria-label={name}>
          {options.map((o) => {
            const on = chosen.includes(o.key);
            return multi ? (
              <label key={o.key} className={`axis-menu-row ${on ? 'on' : ''}`}>
                <input type="checkbox" checked={on} disabled={on && chosen.length === 1} onChange={() => onPick(o.key)} /> {o.label}
              </label>
            ) : (
              <button key={o.key} type="button" role="menuitemradio" aria-checked={on} className={`axis-menu-row ${on ? 'on' : ''}`} onClick={() => { setOpen(false); if (!on) onPick(o.key); }}>
                <svg className="axis-menu-tick" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{on && <path d="M5 12l5 5 9-10" />}</svg>
                {o.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** What evening out to the same pace does, said where it is chosen and where it is on (the runner's "zaznacz tez co to oznacza"). */
const EVENED_ABOUT = msg('Each value is shown as it would be at its segment’s mean pace. How the metric goes with the pace is learnt from that segment’s runs, beside its change over the days, so the trend itself stays. What is left is what the pace does not explain: form, technique. It matters most for cadence, ground contact, step length, oscillation and power, which change with the pace. The pace itself is never moved, nor anything when pace and time cannot be told apart; in Relation it is off, as the pace may be an axis there.');

/** Over the values evened out: a mark beside the y axis, naming it, its meaning in its title. */
function EvenedMark() {
  return <span className="evened-mark" title={t(EVENED_ABOUT)}>{t('at the same pace')}</span>;
}

/** The values evened out to the same pace, on or off, with what it means in a bubble opened by its ⓘ. */
function PaceEven({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <span ref={box} className="pace-even-pick">
      <label className="axis-pick">
        <input type="checkbox" className="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
        <span>{t('Same pace')}</span>
      </label>
      <button type="button" className="info-btn" aria-expanded={open} aria-label={t('What is Same pace?')} title={t('What is Same pace?')} onClick={() => setOpen((o) => !o)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
      </button>
      {open && <span className="pace-even-about" role="note">{t(EVENED_ABOUT)}</span>}
    </span>
  );
}
