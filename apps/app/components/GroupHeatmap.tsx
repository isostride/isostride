'use client';

import { useState } from 'react';
import { ensureSpan, niceTicks, robustExtent, useWidth } from './chartKit';
import { t } from '@/lib/i18n';

/** The most cells an axis of a heatmap draws: wider cells past them. */
const MAX_CELLS = 40;
const LEFT = 52;
const RIGHT = 12;
const TOP = 8;
const BOTTOM = 26;
const GAP = 18;

/** An axis of the heatmap: a metric, how its values read, its least range, which way it runs, its width of a cell. */
export interface HeatAxis {
  title: string;
  format: (v: number) => string;
  tick: (v: number, decimals?: number) => string;
  minSpan: number;
  /** a pace: faster to the right on x, at the top on y */
  invert?: boolean;
  /** the width of a cell when the resolution is the metric's own (Auto) */
  binWidth?: number;
}

/** A series of the heatmap: its points, each an effort's (or a gathering's) two values. */
export interface HeatGroup {
  key: string;
  label: string;
  color: string;
  points: { x: number; y: number }[];
}

/** The cells of an axis: of the metric's own width on its multiples (at most MAX_CELLS), else as many as asked. */
function cellsOf(lo: number, hi: number, width: number | undefined, asked: number | undefined): { lo: number; hi: number; n: number } {
  if (!asked && width && width > 0) {
    let w = width;
    while ((hi - lo) / w > MAX_CELLS) w *= 2;
    const a = Math.floor(lo / w) * w;
    const b = Math.max(a + w, Math.ceil(hi / w) * w);
    return { lo: a, hi: b, n: Math.round((b - a) / w) };
  }
  return { lo, hi, n: asked ?? 16 };
}

/** A cell's colour: the scale's two mixed by its share of the most (its square root, so the few still show). */
// i18n-ignore: a CSS colour, not a text
const mix = (scale: { low: string; high: string }, f: number) => `color-mix(in oklab, ${scale.high} ${Math.round(100 * Math.sqrt(f))}%, ${scale.low})`;

/**
 * The distribution of two metrics at once (the runner's "w distribution na osie ... przycisk przy osi x i y z wyborami", the
 * y axis a second metric): a two-dimensional histogram, each cell how many of a series' points fall in it, in the two colours set
 * in Settings ("heatmapa powinna byc 2 kolorowa... ustawiana w settingsach"), from the fewest to the most, its scale over it; a
 * panel a series, side by side, on the same axes, its grid and ticks; a cell pointed at says its ranges and its efforts
 * ("wartosci po najechaniu myszka").
 */
export function GroupHeatmap({ x, y, groups, height, bins, scale, countText }: {
  x: HeatAxis;
  y: HeatAxis;
  groups: HeatGroup[];
  height: number;
  /** the cells of each axis; the metric's own width when left out */
  bins?: number;
  /** the colours of the fewest and of the most */
  scale: { low: string; high: string };
  /** what the points are, by their number: "38 efforts" */
  countText: (n: number) => string;
}) {
  const [box, width] = useWidth(800);
  const [hover, setHover] = useState<{ g: string; i: number; j: number; mx: number; my: number } | null>(null);
  const all = groups.flatMap((g) => g.points);
  if (!all.length) return <div ref={box} className="group-heatmap"><p className="muted small">{t('no data here')}</p></div>;
  const xs = cellsOf(...ensureSpan(...robustExtent(all.map((p) => p.x), 0.01, 0.04), x.minSpan), x.binWidth, bins);
  const ys = cellsOf(...ensureSpan(...robustExtent(all.map((p) => p.y), 0.01, 0.04), y.minSpan), y.binWidth, bins);
  const G = Math.max(1, groups.length);
  const cols = Math.min(G, 3);
  const rows = Math.ceil(G / cols);
  const panelW = Math.max(120, (width - (cols - 1) * GAP) / cols);
  const panelH = Math.max(140, (height - 30 - (rows - 1) * GAP) / rows - 22);
  const plotW = Math.max(0, panelW - LEFT - RIGHT);
  const plotH = Math.max(0, panelH - TOP - BOTTOM);
  const fx = (v: number) => (Math.min(Math.max(v, xs.lo), xs.hi) - xs.lo) / (xs.hi - xs.lo);
  const fy = (v: number) => (Math.min(Math.max(v, ys.lo), ys.hi) - ys.lo) / (ys.hi - ys.lo);
  const px = (v: number) => LEFT + (x.invert ? 1 - fx(v) : fx(v)) * plotW;
  const py = (v: number) => TOP + (y.invert ? fy(v) : 1 - fy(v)) * plotH;
  const [cw, ch] = [(xs.hi - xs.lo) / xs.n, (ys.hi - ys.lo) / ys.n];
  const xt = niceTicks(xs.lo, xs.hi, Math.max(3, Math.round(plotW / 80))).filter((v) => v >= xs.lo && v <= xs.hi);
  const yt = niceTicks(ys.lo, ys.hi, Math.max(3, Math.round(plotH / 40))).filter((v) => v >= ys.lo && v <= ys.hi);
  // Each series' cells, and the most of any one: one scale for every panel.
  const counted = groups.map((g) => {
    const c = new Map<number, number>();
    for (const p of g.points) {
      const i = Math.min(xs.n - 1, Math.max(0, Math.floor((p.x - xs.lo) / cw)));
      const j = Math.min(ys.n - 1, Math.max(0, Math.floor((p.y - ys.lo) / ch)));
      c.set(j * xs.n + i, (c.get(j * xs.n + i) ?? 0) + 1);
    }
    return c;
  });
  const top = Math.max(1, ...counted.flatMap((c) => [...c.values()]));
  /** The cell under the pointer, of a panel's own coordinates. */
  const cellAt = (mx: number, my: number): [number, number] | null => {
    let a = (mx - LEFT) / plotW;
    let b = (my - TOP) / plotH;
    if (a < 0 || a > 1 || b < 0 || b > 1) return null;
    if (x.invert) a = 1 - a;
    b = y.invert ? b : 1 - b;
    return [Math.min(xs.n - 1, Math.floor(a * xs.n)), Math.min(ys.n - 1, Math.floor(b * ys.n))];
  };
  return (
    <div ref={box} className="group-heatmap">
      {/* The scale: the fewest to the most efforts in a cell. */}
      <div className="heat-legend" aria-hidden="true">
        <span className="muted small">{t('Efforts in a cell')}</span>
        <span className="tnum small">1</span>
        <i className="heat-legend-bar" style={{ background: `linear-gradient(90deg, ${mix(scale, 0)}, ${mix(scale, 0.25)}, ${mix(scale, 1)})` }} />
        <span className="tnum small">{top}</span>
      </div>
      <div className="heat-panels" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: GAP }}>
        {groups.map((g, k) => {
          const counts = counted[k];
          const h = hover?.g === g.key ? hover : null;
          const c = h ? counts.get(h.j * xs.n + h.i) ?? 0 : 0;
          return (
            <div key={g.key} className="heat-panel" data-group={g.key}>
              <div className="heat-head"><i className="key-dot" style={{ background: g.color }} /> {g.label}<span className="muted tnum"> · {countText(g.points.length)}</span></div>
              <div className="heat-plot">
                <svg width={panelW} height={panelH} role="img" aria-label={t('{y} against {x}', { y: y.title, x: x.title })} style={{ display: 'block' }}
                  onMouseMove={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    const [mx, my] = [e.clientX - r.left, e.clientY - r.top];
                    const at = cellAt(mx, my);
                    setHover(at ? { g: g.key, i: at[0], j: at[1], mx, my } : null);
                  }}
                  onMouseLeave={() => setHover(null)}>
                  <rect x={LEFT} y={TOP} width={plotW} height={plotH} rx={6} fill="var(--surface-2)" fillOpacity={0.6} />
                  {/* The grid and the ticks of both axes. */}
                  {yt.map((v) => (
                    <g key={`y${v}`}>
                      <line x1={LEFT} x2={LEFT + plotW} y1={py(v)} y2={py(v)} stroke="var(--grid)" />
                      <line x1={LEFT - 4} x2={LEFT} y1={py(v)} y2={py(v)} stroke="var(--axis)" />
                      <text x={LEFT - 7} y={py(v) + 3.5} fontSize="10" textAnchor="end" fill="var(--muted)" className="tnum">{y.tick(v)}</text>
                    </g>
                  ))}
                  {xt.map((v) => (
                    <g key={`x${v}`}>
                      <line x1={px(v)} x2={px(v)} y1={TOP} y2={TOP + plotH} stroke="var(--grid)" />
                      <line x1={px(v)} x2={px(v)} y1={TOP + plotH} y2={TOP + plotH + 4} stroke="var(--axis)" />
                      <text x={px(v)} y={TOP + plotH + 16} fontSize="10" textAnchor="middle" fill="var(--muted)" className="tnum">{x.tick(v)}</text>
                    </g>
                  ))}
                  <line x1={LEFT} x2={LEFT} y1={TOP} y2={TOP + plotH} stroke="var(--axis)" />
                  <line x1={LEFT} x2={LEFT + plotW} y1={TOP + plotH} y2={TOP + plotH} stroke="var(--axis)" />
                  {[...counts.entries()].map(([key, n]) => {
                    const [i, j] = [key % xs.n, Math.floor(key / xs.n)];
                    const [x0, x1] = [px(xs.lo + i * cw), px(xs.lo + (i + 1) * cw)].sort((a, b) => a - b);
                    const [y0, y1] = [py(ys.lo + j * ch), py(ys.lo + (j + 1) * ch)].sort((a, b) => a - b);
                    const on = h && h.i === i && h.j === j;
                    return <rect key={key} className="heat-cell" x={x0} y={y0} width={Math.max(1, x1 - x0 - 0.5)} height={Math.max(1, y1 - y0 - 0.5)} style={{ fill: mix(scale, n / top) }} stroke={on ? 'var(--text)' : 'none'} strokeWidth={on ? 1.5 : 0} />;
                  })}
                  {/* The cell pointed at, even an empty one. */}
                  {h && !counts.has(h.j * xs.n + h.i) && (() => {
                    const [x0, x1] = [px(xs.lo + h.i * cw), px(xs.lo + (h.i + 1) * cw)].sort((a, b) => a - b);
                    const [y0, y1] = [py(ys.lo + h.j * ch), py(ys.lo + (h.j + 1) * ch)].sort((a, b) => a - b);
                    return <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="none" stroke="var(--muted)" strokeDasharray="3 2" />;
                  })()}
                </svg>
                {h && (
                  <div className="tooltip" style={{ left: h.mx > panelW - 220 ? h.mx - 14 : h.mx + 14, top: Math.max(4, h.my - 10), transform: h.mx > panelW - 220 ? 'translate(-100%, -100%)' : 'translate(0, -100%)' }}>
                    <div className="muted">{x.title}: <b className="tnum">{x.tick(xs.lo + h.i * cw)}–{x.format(xs.lo + (h.i + 1) * cw)}</b></div>
                    <div className="muted">{y.title}: <b className="tnum">{y.tick(ys.lo + h.j * ch)}–{y.format(ys.lo + (h.j + 1) * ch)}</b></div>
                    <div><b className="tnum">{countText(c)}</b>{g.points.length ? <span className="muted"> · {Math.round((100 * c) / g.points.length)} % {t('of the series')}</span> : null}</div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
