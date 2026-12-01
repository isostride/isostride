'use client';

import { useState, type ReactNode } from 'react';
import { ensureSpan, niceTicks, robustExtent, tickDecimals, TipRow, useWidth } from './chartKit';
import { useExpandedHeight } from './Expandable';
import { t } from '@/lib/i18n';

/** The most bins a histogram of the metric's own width draws: wider bins past them. */
const MAX_BINS = 400;
const LEFT = 46;
const RIGHT = 16;
const AXIS = 22;

/** A group of a band: a segment's efforts, or group A or B of a split. */
export interface DistGroup {
  key: string;
  label: string;
  color: string;
  values: number[];
  /** its mean as the verdict takes it (the mean of its runs' means); else the mean of its values */
  mean?: number | null;
}

/** A band: a metric, how its values read, its groups and what is said over it (a split's verdict). */
export interface DistBand {
  key: string;
  title: string;
  format: (v: number) => string;
  tick: (v: number, decimals?: number) => string;
  minSpan: number;
  /** a pace: faster to the right */
  invert?: boolean;
  /** the width of a bin when the resolution is the metric's own (Auto): from its zones or its scale */
  binWidth?: number;
  groups: DistGroup[];
  note?: ReactNode;
}

/**
 * The distribution of each metric's values over the groups (the runner's Compare: "zamiast trends, efforts a/b ... przelaczniki
 * roznych wizualizacji"): a histogram a band, each group's bars side by side in a bin, their heights the group's share (a group of
 * more efforts no taller for it), the share's axis at the left with its grid, each group's mean a line of its colour; the axes
 * marked ("brakuje znacznikow osi"); a bin pointed at says its range and each group's share and count ("wartosci po najechaniu
 * myszka").
 */
export function GroupDistribution({ bands, bandHeight: asked = 150, bins, heads = true, countText }: {
  bands: DistBand[];
  bandHeight?: number;
  /** the bins of each histogram; by the number of values when left out */
  bins?: number;
  /** each band's title over it; none when the axis's choice names it (Compare) */
  heads?: boolean;
  /** what the values are, by their number: "38 efforts" */
  countText?: (n: number) => string;
}) {
  const [box, width] = useWidth(800);
  const [hover, setHover] = useState<{ band: string; i: number; mx: number; my: number } | null>(null);
  // Taller on the whole screen, as the card's other charts (components/Expandable).
  const bandHeight = Math.round(useExpandedHeight(asked * Math.max(1, bands.length)) / Math.max(1, bands.length));
  const plotW = Math.max(0, width - LEFT - RIGHT);
  const count = countText ?? ((n: number) => String(n));
  return (
    <div ref={box} className="group-dist">
      {bands.map((band) => {
        const base = bandHeight - AXIS;
        const all = band.groups.flatMap((g) => g.values).filter(Number.isFinite);
        const head = heads || band.note ? <div className="dist-band-head">{heads && <b>{band.title}</b>}{band.note}</div> : null;
        if (!all.length) return <div key={band.key} className="dist-band" data-metric={band.key}>{head}<p className="muted small">{t('no data here')}</p></div>;
        let [lo, hi] = ensureSpan(...robustExtent(all, 0.01, 0.05), band.minSpan);
        // The metric's own bins (Auto): of its width, on its multiples (so on the zones' boundaries), at most MAX_BINS of them;
        // else as many as asked across the range.
        let n: number;
        if (!bins && band.binWidth && band.binWidth > 0) {
          let bw = band.binWidth;
          while ((hi - lo) / bw > MAX_BINS) bw *= 2;
          lo = Math.floor(lo / bw) * bw;
          hi = Math.max(lo + bw, Math.ceil(hi / bw) * bw);
          n = Math.round((hi - lo) / bw);
        } else n = bins ?? Math.max(6, Math.min(24, Math.round(Math.sqrt(all.length) * 2)));
        const w = (hi - lo) / n;
        const fx = (v: number) => (Math.min(Math.max(v, lo), hi) - lo) / (hi - lo);
        const px = (v: number) => LEFT + (band.invert ? 1 - fx(v) : fx(v)) * plotW;
        const counts = band.groups.map((g) => {
          const c: number[] = new Array(n).fill(0);
          for (const v of g.values) if (Number.isFinite(v)) c[Math.min(n - 1, Math.max(0, Math.floor((v - lo) / w)))]++;
          return c;
        });
        const shares = counts.map((c, g) => c.map((x) => (band.groups[g].values.length ? x / band.groups[g].values.length : 0)));
        // The share's axis: round ticks up to the tallest bar, the bars drawn against the last.
        const tallest = Math.max(...shares.flat(), 0.01);
        const yt = niceTicks(0, tallest, Math.max(3, Math.round(base / 60)));
        const top = Math.max(tallest, yt[yt.length - 1] ?? tallest);
        const inner = base - 8;
        const py = (v: number) => base - (v / top) * inner;
        const ticks = niceTicks(lo, hi, Math.max(3, Math.round(plotW / 90))).filter((v) => v >= lo && v <= hi);
        const G = band.groups.length;
        const h = hover?.band === band.key ? hover : null;
        const binEdges = (i: number) => [px(lo + i * w), px(lo + (i + 1) * w)].sort((p, q) => p - q);
        return (
          <div key={band.key} className="dist-band" data-metric={band.key}>
            {head}
            <div className="dist-plot">
              <svg width={width} height={bandHeight} role="img" aria-label={t('Distribution · {metrics}', { metrics: band.title })} style={{ display: 'block' }}
                onMouseMove={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const [mx, my] = [e.clientX - r.left, e.clientY - r.top];
                  let f = (mx - LEFT) / plotW;
                  if (f < 0 || f > 1 || my > base) { setHover(null); return; }
                  if (band.invert) f = 1 - f;
                  setHover({ band: band.key, i: Math.min(n - 1, Math.floor(f * n)), mx, my });
                }}
                onMouseLeave={() => setHover(null)}>
                <rect x={LEFT} y={0} width={plotW} height={base} rx={8} fill="var(--surface-2)" fillOpacity={0.6} />
                {/* The share's axis: its grid, ticks and values. */}
                {yt.map((v) => (
                  <g key={`y${v}`}>
                    <line x1={LEFT} x2={LEFT + plotW} y1={py(v)} y2={py(v)} stroke="var(--grid)" />
                    <line x1={LEFT - 4} x2={LEFT} y1={py(v)} y2={py(v)} stroke="var(--axis)" />
                    <text x={LEFT - 7} y={py(v) + 3.5} fontSize="10" textAnchor="end" fill="var(--muted)" className="tnum">{`${Math.round(v * 100)} %`}</text>
                  </g>
                ))}
                {/* The bin pointed at. */}
                {h && (() => { const [a, b] = binEdges(h.i); return <rect x={a} y={0} width={b - a} height={base} fill="var(--text)" fillOpacity={0.06} />; })()}
                {shares.map((s, g) => s.map((v, i) => {
                  if (!v) return null;
                  const [a, b] = binEdges(i);
                  const each = (b - a - 2) / G;
                  const hgt = base - py(v);
                  return <rect key={`${g}-${i}`} className="dist-bar" data-group={band.groups[g].key} x={a + 1 + g * each} y={base - hgt} width={Math.max(1, each)} height={hgt} rx={1.5} fill={band.groups[g].color} fillOpacity={h && h.i !== i ? 0.55 : 0.85} />;
                }))}
                {band.groups.map((g, i) => {
                  const vals = g.values.filter(Number.isFinite);
                  const mean = g.mean ?? (vals.length ? vals.reduce((p, q) => p + q, 0) / vals.length : null);
                  if (mean === null) return null;
                  return (
                    <g key={g.key} className="dist-mean" data-group={g.key}>
                      <line x1={px(mean)} x2={px(mean)} y1={4} y2={base} stroke={g.color} strokeWidth="2" strokeDasharray="5 3" />
                      <text x={px(mean) + 4} y={14 + i * 13} fontSize="10.5" fontWeight="600" fill="var(--text)" stroke="var(--surface)" strokeWidth="3" paintOrder="stroke">{G > 1 ? `${g.label} ${band.format(mean)}` : t('avg {value}', { value: band.format(mean) })}</text>
                    </g>
                  );
                })}
                {/* The metric's axis: its line, ticks and values. */}
                <line x1={LEFT} x2={LEFT} y1={0} y2={base} stroke="var(--axis)" />
                <line x1={LEFT} x2={LEFT + plotW} y1={base} y2={base} stroke="var(--axis)" />
                {ticks.map((v) => (
                  <g key={v}>
                    <line x1={px(v)} x2={px(v)} y1={base} y2={base + 4} stroke="var(--axis)" />
                    <text x={px(v)} y={base + 15} fontSize="10" textAnchor="middle" fill="var(--muted)" className="tnum">{band.tick(v, tickDecimals(ticks))}</text>
                  </g>
                ))}
              </svg>
              {h && (
                <div className="tooltip" style={{ left: h.mx > width - 240 ? h.mx - 14 : h.mx + 14, top: Math.max(4, h.my - 10), transform: h.mx > width - 240 ? 'translate(-100%, -100%)' : 'translate(0, -100%)' }}>
                  <div><b className="tnum">{band.tick(lo + h.i * w)}–{band.format(lo + (h.i + 1) * w)}</b></div>
                  {band.groups.map((g, k) => <TipRow key={g.key} kind="dot" color={g.color} label={g.label} value={`${Math.round(shares[k][h.i] * 100)} % · ${count(counts[k][h.i])}`} />)}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
