'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { ensureSpan, niceTicks, robustExtent, TipRow, useWidth } from './chartKit';
import { useExpandedHeight } from './Expandable';
import { number, t } from '@/lib/i18n';

const LEFT = 58;
const RIGHT = 16;
const TOP = 10;
const BOTTOM = 30;

/** What a metric of the relation shows: its name, a value, a tick, which way its axis runs. */
export interface RelationMetric {
  key: string;
  title: string;
  short: string;
  format: (v: number) => string;
  tick: (v: number, decimals?: number) => string;
  minSpan: number;
  /** a pace: faster to the right on x, at the top on y */
  invert?: boolean;
  steps?: number[];
}

function ticksOf(lo: number, hi: number, steps: number[] | undefined, count: number): number[] {
  if (!steps?.length) return niceTicks(lo, hi, count);
  const step = steps.find((s) => (hi - lo) / s <= count) ?? steps[steps.length - 1];
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}

/** A group of points of the relation: the run's windows, a segment's efforts, or group A or B of a split. */
export interface RelationGroup {
  key: string;
  label: string;
  color: string;
  points: { x: number; y: number }[];
}

interface Bin { a: number; b: number; mean: number; sd: number; n: number }

/**
 * One metric against another (the runner's "2. zaleznosc metryki od metryki ... os x - metryka np. power, os y metryka predkosc",
 * the points asked as "srednia i odchylenie"; on Compare too, a group a segment or A and B of a split: "czy a i b ... mozna
 * pokazac na widoku zaleznosci?"): the x axis cut into round bins, each group's mean of y in each bin with its standard deviation
 * (a point, its ±SD whiskers, the means joined, the spread a band), its points faint behind; a bin of fewer than `minPerBin`
 * points left out. The two axes the two metrics shown first, swapped by a button; the correlation in the head.
 */
export function RunRelation({ metrics, xKey, yKey, onSwap, groups, height: asked, minPerBin = 3, countText, about, picks }: {
  /** the metrics of the two axes, and others for their names */
  metrics: RelationMetric[];
  /** the axes: the two metrics shown first (the runner's "przy wybranych 2 metrykach wykres x-y automatycznie je wybiera"); none without two */
  xKey: string | null;
  yKey: string | null;
  /** the two axes swapped ("daj tylko mozliwosc swap") */
  onSwap: () => void;
  groups: RelationGroup[];
  height: number;
  minPerBin?: number;
  /** what the points are, by their number: "240 windows of 10 s …", "38 efforts …" */
  countText: (n: number) => string;
  /** what the bins are, said in the head after the count ("each bin its mean ± SD") */
  about?: string;
  /** the choices of the axes' metrics, at the y axis (over it) and at the x axis (under it, at its right): Compare's ("przycisk przy osi x i y z wyborami") */
  picks?: { x: ReactNode; y: ReactNode };
}) {
  const [box, width] = useWidth();
  // The bin of x pointed at, and where ("wartosci po najechaniu myszka"): each group's mean ± SD there.
  const [hover, setHover] = useState<{ a: number; mx: number; my: number } | null>(null);
  // Taller on the whole screen of a card that grows (Compare's); the Run screen gives its own height.
  const height = useExpandedHeight(asked);
  const mx = metrics.find((m) => m.key === xKey);
  const my = metrics.find((m) => m.key === yKey);
  const plotW = Math.max(0, width - LEFT - RIGHT);
  const plotH = Math.max(40, height - TOP - BOTTOM);
  const all = useMemo(() => groups.flatMap((g) => g.points), [groups]);
  const drawn = useMemo(() => {
    if (!mx || !my || all.length < 2) return null;
    const [x0, x1] = ensureSpan(...robustExtent(all.map((p) => p.x), 0.01, 0.04), mx.minSpan);
    const [y0, y1] = ensureSpan(...robustExtent(all.map((p) => p.y), 0.01, 0.06), my.minSpan);
    const px = (v: number) => { const f = (Math.min(Math.max(v, x0), x1) - x0) / (x1 - x0); return LEFT + (mx.invert ? 1 - f : f) * plotW; };
    const py = (v: number) => { const f = (Math.min(Math.max(v, y0), y1) - y0) / (y1 - y0); return TOP + (my.invert ? f : 1 - f) * plotH; };
    // Round bins of x, the same for every group: about 16, fewer with few points.
    const xt = ticksOf(x0, x1, mx.steps, Math.max(4, Math.min(16, Math.round(all.length / (2 * minPerBin)))));
    const step = xt.length > 1 ? xt[1] - xt[0] : (x1 - x0) / 8;
    const start = Math.floor(x0 / step) * step;
    const binsOf = (pts: { x: number; y: number }[]): Bin[] => {
      const by = new Map<number, number[]>();
      for (const p of pts) { const k = Math.floor((p.x - start) / step); by.set(k, [...(by.get(k) ?? []), p.y]); }
      return [...by.entries()].filter(([, ys]) => ys.length >= minPerBin).sort((a, b) => a[0] - b[0]).map(([k, ys]) => {
        const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
        const sd = Math.sqrt(ys.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, ys.length - 1));
        const a = start + k * step;
        return { a, b: a + step, mean, sd, n: ys.length };
      });
    };
    // Pearson's correlation of all the points.
    const n = all.length;
    const [mX, mY] = [all.reduce((a, p) => a + p.x, 0) / n, all.reduce((a, p) => a + p.y, 0) / n];
    let sxy = 0; let sxx = 0; let syy = 0;
    for (const p of all) { sxy += (p.x - mX) * (p.y - mY); sxx += (p.x - mX) ** 2; syy += (p.y - mY) ** 2; }
    const r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
    /** The bin of x under the pointer: its start. */
    const binAt = (at: number): number | null => {
      let f = (at - LEFT) / plotW;
      if (f < 0 || f > 1) return null;
      if (mx.invert) f = 1 - f;
      const v = x0 + f * (x1 - x0);
      return start + Math.floor((v - start) / step) * step;
    };
    return { px, py, binAt, step, bins: groups.map((g) => binsOf(g.points)), r, xt: ticksOf(x0, x1, mx.steps, Math.max(3, Math.round(plotW / 90))), yt: ticksOf(y0, y1, my.steps, Math.max(3, Math.round(plotH / 45))) };
  }, [mx, my, all, groups, plotW, plotH, minPerBin]);

  return (
    <div ref={box} className="run-relation">
      <div className="relation-head">
        {picks && picks.y}
        {mx && my ? (
          <>
            {!picks && <b className="relation-axes">{t('{y} against {x}', { y: my.title, x: mx.title })}</b>}
            <button type="button" className="btn sm relation-swap" onClick={onSwap} aria-label={t('Swap the axes')} title={t('Swap the axes')}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4" /></svg>
              {t('Swap')}
            </button>
          </>
        ) : !picks && <span className="muted small">{t('Show two metrics above to see one against the other.')}</span>}
        <span className="muted small tnum">
          {!mx || !my ? '' : drawn ? `${countText(all.length)}${about ? ` · ${about}` : ''}` : t('no data here')}
          {drawn?.r !== null && drawn?.r !== undefined ? ` · r = ${number(drawn.r, 2)}` : ''}
        </span>
        {groups.length > 1 && !picks && <span className="relation-keys">{groups.map((g) => <span key={g.key} className="legend-key"><i className="key-dot" style={{ background: g.color }} /> {g.label}</span>)}</span>}
      </div>
      <div className="relation-plot">
      <svg width={width} height={height} role="img" aria-label={mx && my ? t('{y} against {x}', { y: my.title, x: mx.title }) : t('Relation')} style={{ display: 'block' }}
        onMouseMove={(e) => {
          if (!drawn) return;
          const r = e.currentTarget.getBoundingClientRect();
          const [x, y] = [e.clientX - r.left, e.clientY - r.top];
          const a = y < TOP || y > TOP + plotH ? null : drawn.binAt(x);
          setHover(a === null ? null : { a, mx: x, my: y });
        }}
        onMouseLeave={() => setHover(null)}>
        <rect x={LEFT} y={TOP} width={plotW} height={plotH} rx={8} fill="var(--surface-2)" fillOpacity={0.6} />
        {drawn && mx && my && (
          <>
            {drawn.yt.map((v) => (
              <g key={`y${v}`}>
                <line x1={LEFT} x2={LEFT + plotW} y1={drawn.py(v)} y2={drawn.py(v)} stroke="var(--grid)" />
                <text x={LEFT - 6} y={drawn.py(v) + 3.5} fontSize="10" textAnchor="end" fill="var(--muted)" className="tnum">{my.tick(v)}</text>
              </g>
            ))}
            {/* The x axis's grid, ticks and values; the axes' lines ("brakuje znacznikow osi"). */}
            {drawn.xt.map((v) => (
              <g key={`x${v}`}>
                <line x1={drawn.px(v)} x2={drawn.px(v)} y1={TOP} y2={TOP + plotH} stroke="var(--grid)" />
                <line x1={drawn.px(v)} x2={drawn.px(v)} y1={TOP + plotH} y2={TOP + plotH + 4} stroke="var(--axis)" />
                <text x={drawn.px(v)} y={TOP + plotH + 16} fontSize="10" textAnchor="middle" fill="var(--muted)" className="tnum">{mx.tick(v)}</text>
              </g>
            ))}
            {drawn.yt.map((v) => <line key={`yt${v}`} x1={LEFT - 4} x2={LEFT} y1={drawn.py(v)} y2={drawn.py(v)} stroke="var(--axis)" />)}
            <line x1={LEFT} x2={LEFT} y1={TOP} y2={TOP + plotH} stroke="var(--axis)" />
            <line x1={LEFT} x2={LEFT + plotW} y1={TOP + plotH} y2={TOP + plotH} stroke="var(--axis)" />
            {/* The bin pointed at. */}
            {hover && (() => { const [a, b] = [drawn.px(hover.a), drawn.px(hover.a + drawn.step)].sort((p, q) => p - q); return <rect x={a} y={TOP} width={b - a} height={plotH} fill="var(--text)" fillOpacity={0.06} pointerEvents="none" />; })()}
            {!picks && <text x={LEFT + plotW} y={TOP + plotH + 27} fontSize="10" textAnchor="end" fill="var(--text-2)">{mx.title}</text>}
            {!picks && <text x={LEFT + 6} y={TOP + 12} fontSize="10" fill="var(--text-2)">{my.title}</text>}
            {/* Each group's points, faint. */}
            {groups.map((g) => g.points.map((p, i) => <circle key={`${g.key}${i}`} className="rel-window" data-group={g.key} cx={drawn.px(p.x)} cy={drawn.py(p.y)} r={groups.length > 1 ? 2.5 : 2} fill={g.color} fillOpacity={groups.length > 1 ? 0.35 : 0.22} />))}
            {/* Each group's bins: its mean ± SD, the band of the spread, the means joined. */}
            {groups.map((g, k) => {
              const bins = drawn.bins[k];
              const cx = (s: Bin) => drawn.px((s.a + s.b) / 2);
              return (
                <g key={g.key} className="rel-group" data-group={g.key}>
                  {bins.length > 1 && <path d={[...bins.map((s, i) => `${i ? 'L' : 'M'}${cx(s).toFixed(1)},${drawn.py(s.mean + s.sd).toFixed(1)}`), ...[...bins].reverse().map((s) => `L${cx(s).toFixed(1)},${drawn.py(s.mean - s.sd).toFixed(1)}`), 'Z'].join('')} fill={g.color} fillOpacity={0.1} />}
                  {bins.length > 1 && <path d={bins.map((s, i) => `${i ? 'L' : 'M'}${cx(s).toFixed(1)},${drawn.py(s.mean).toFixed(1)}`).join('')} fill="none" stroke={g.color} strokeWidth="2" strokeLinejoin="round" />}
                  {bins.map((s) => {
                    const [ya, yb] = [drawn.py(s.mean - s.sd), drawn.py(s.mean + s.sd)];
                    return (
                      <g key={s.a} className="rel-bin">
                        <line x1={cx(s)} x2={cx(s)} y1={ya} y2={yb} stroke={g.color} strokeWidth="1.5" />
                        <line x1={cx(s) - 4} x2={cx(s) + 4} y1={ya} y2={ya} stroke={g.color} strokeWidth="1.5" />
                        <line x1={cx(s) - 4} x2={cx(s) + 4} y1={yb} y2={yb} stroke={g.color} strokeWidth="1.5" />
                        <circle cx={cx(s)} cy={drawn.py(s.mean)} r={4} fill="var(--surface)" stroke={g.color} strokeWidth="2" />
                        <title>{`${groups.length > 1 ? `${g.label} · ` : ''}${mx.tick(s.a)}–${mx.format(s.b)}: ${my.short} ${my.format(s.mean)} ± ${my.tick(s.sd)} · ${countText(s.n)}`}</title>
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </>
        )}
      </svg>
      {hover && drawn && mx && my && (() => {
        const rows = groups.flatMap((g, k) => { const s = drawn.bins[k].find((b) => Math.abs(b.a - hover.a) < drawn.step / 2); return s ? [{ g, s }] : []; });
        const right = hover.mx > width - 260;
        return (
          <div className="tooltip" style={{ left: right ? hover.mx - 14 : hover.mx + 14, top: Math.max(4, hover.my - 10), transform: right ? 'translate(-100%, -100%)' : 'translate(0, -100%)' }}>
            <div><span className="muted">{mx.short} </span><b className="tnum">{mx.tick(hover.a)}–{mx.format(hover.a + drawn.step)}</b></div>
            {rows.length ? rows.map(({ g, s }) => <TipRow key={g.key} kind="dot" color={g.color} label={groups.length > 1 ? g.label : my.short} value={`${my.format(s.mean)} ± ${my.tick(s.sd)} · ${countText(s.n)}`} />)
              : <div className="muted">{t('Too few points here')}</div>}
          </div>
        );
      })()}
      </div>
      {picks && <div className="axis-pick-row x">{picks.x}</div>}
    </div>
  );
}
