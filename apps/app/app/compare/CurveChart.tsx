'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState, type MouseEvent } from 'react';
import { ItemKey, Mark, coverTicks, ensureSpan, tickDecimals, useExpandedHeight, useWidth, type Shape } from '@/components';
import { number, t } from '@isostride/core/i18n';

const M = { l: 52, r: 16, b: 26 };

export interface CurveLine {
  key: string;
  label: string;
  color: string;
  shape: Shape;
  /** by duration, s; the value a pace in s/km or a power in W; the note names the run, the href opens it with the stretch selected */
  points: { duration: number; value: number; note: string; href?: string }[];
  /** the estimated curve, drawn dashed */
  estimate?: { duration: number; value: number }[];
  /** the estimate past the lengths it was fitted to, drawn dotted and fainter: an extrapolation */
  extrapolate?: { duration: number; value: number }[];
  /** the estimate at any length of time, read under the pointer; NaN where no model describes that length (no gap is measured there) */
  estimateAt?: (duration: number) => number;
}

const durationLabel = (d: number) => (d < 60 ? `${number(d)} s` : d < 3600 ? `${number(+(d / 60).toFixed(1))} min` : `${number(+(d / 3600).toFixed(1))} h`);

/**
 * A curve of bests by length of time on a logarithmic axis, one line per item (Analysis: the
 * fastest stretch of each length as a pace, or the highest average power).
 * `higherIsBetter` draws the higher values higher (power); otherwise the lower ones (a pace). `gap`
 * words a best's distance to the estimate.
 */
export function CurveChart({ label, lines, durations, format, tick, gap, higherIsBetter = false, highlight = null, minSpan = 0, height = 300 }: {
  label: string; lines: CurveLine[]; durations: number[]; format: (v: number) => string; tick: (v: number, decimals?: number) => string;
  gap: (measured: number, estimate: number) => string; higherIsBetter?: boolean;
  /** a best ringed on the chart, by its line's key and its length (the row under the pointer in the table of bests) */
  highlight?: { key: string; duration: number } | null; minSpan?: number; height?: number;
}) {
  const [box, width] = useWidth();
  const router = useRouter();
  const [hover, setHover] = useState<{ mx: number; duration: number; near: { l: CurveLine; p: CurveLine['points'][number] } | null } | null>(null);
  const H = useExpandedHeight(height);
  const T = 10;
  const pts = lines.flatMap((l) => l.points);
  const scale = useMemo(() => {
    if (!pts.length) return null;
    const all = [...pts, ...lines.flatMap((l) => [...(l.estimate ?? []), ...(l.extrapolate ?? [])])];
    const ds = all.map((p) => Math.log(p.duration));
    const vs = all.map((p) => p.value);
    const span = Math.max(...vs) - Math.min(...vs) || Math.abs(vs[0]) * 0.05 || 1;
    const [lo0, hi0] = ensureSpan(Math.min(...vs) - span * 0.06, Math.max(...vs) + span * 0.06, minSpan);
    // The scale ends on gridlines that enclose the curve and its estimate.
    const ticks = coverTicks(lo0, hi0, 4);
    return { d0: Math.min(...ds), d1: Math.max(...ds) || 1, lo: ticks[0] ?? lo0, hi: ticks[ticks.length - 1] ?? hi0, ticks };
    // pts follows lines.
  }, [lines, minSpan]);
  if (!scale) return <div ref={box} className="muted small" style={{ padding: 12 }}>{t('No run with an effort yet: add a run or the runs matching a period.')}</div>;
  const { d0, d1, lo, hi, ticks } = scale;
  const x = (d: number) => M.l + ((Math.log(d) - d0) / (d1 - d0 || 1)) * (width - M.l - M.r);
  const durationAt = (px: number) => Math.exp(d0 + ((px - M.l) / (width - M.l - M.r)) * (d1 - d0 || 1));
  // The better, the higher: a lower pace, a higher power.
  const y = (v: number) => (higherIsBetter ? H - M.b - ((v - lo) / (hi - lo)) * (H - T - M.b) : T + ((v - lo) / (hi - lo)) * (H - T - M.b));
  /** Past the lengths the line's estimate was fitted to. */
  const beyond = (l: CurveLine, d: number) => !!l.extrapolate?.length && !!l.estimate?.length && d > Math.max(...l.estimate.map((p) => p.duration)) * 1.0001;
  const xTicks = durations.filter((d) => Math.log(d) >= d0 - 1e-9 && Math.log(d) <= d1 + 1e-9);
  const move = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const mx = Math.min(width - M.r, Math.max(M.l, e.clientX - r.left));
    const my = e.clientY - r.top;
    let near: { l: CurveLine; p: CurveLine['points'][number] } | null = null;
    let bd = 28 ** 2;
    for (const l of lines) for (const p of l.points) { const dd = (x(p.duration) - mx) ** 2 + (y(p.value) - my) ** 2; if (dd < bd) { bd = dd; near = { l, p }; } }
    setHover({ mx, duration: durationAt(mx), near });
  };
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <svg width={width} height={H} role="img" aria-label={label} onMouseMove={move} onMouseLeave={() => setHover(null)} onClick={() => hover?.near?.p.href && router.push(hover.near.p.href)} style={{ display: 'block', cursor: hover?.near?.p.href ? 'pointer' : 'default' }}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={width - M.r} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
            <text x={M.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" className="tnum">{tick(v, tickDecimals(ticks))}</text>
          </g>
        ))}
        <line x1={M.l} x2={width - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--axis)" />
        {/* Narrow, a label too near the one before gives way (the last one stays), and the last sits inside the edge. */}
        {xTicks.reduce<number[]>((kept, d, k) => (!kept.length || x(d) - x(kept[kept.length - 1]) >= 44 ? [...kept, d] : k === xTicks.length - 1 ? [...kept.slice(0, -1), d] : kept), [])
          .map((d) => <text key={d} x={x(d)} y={H - 8} fontSize="11" fill="var(--muted)" textAnchor={x(d) > width - M.r - 20 ? 'end' : 'middle'}>{durationLabel(d)}</text>)}
        {/* What the bests fall short of the estimate: the area between the two, in the item's colour. */}
        {lines.map((l) => {
          if (!l.estimateAt || l.points.length < 2) return null;
          const sorted = [...l.points].sort((a, b) => a.duration - b.duration).filter((p) => Number.isFinite(l.estimateAt!(p.duration)));
          if (sorted.length < 2) return null;
          const top = sorted.map((p) => `${x(p.duration).toFixed(1)},${y(l.estimateAt!(p.duration)).toFixed(1)}`);
          const bottom = [...sorted].reverse().map((p) => `${x(p.duration).toFixed(1)},${y(p.value).toFixed(1)}`);
          return <polygon key={`s${l.key}`} className="curve-shortfall" points={[...top, ...bottom].join(' ')} fill={l.color} opacity={lines.length > 1 ? 0.06 : 0.1} />;
        })}
        {lines.map((l) => l.estimateAt && l.points.filter((p) => Number.isFinite(l.estimateAt!(p.duration))).map((p) => (
          <line key={`g${l.key}${p.duration}`} className="curve-gap" x1={x(p.duration)} x2={x(p.duration)} y1={y(p.value)} y2={y(l.estimateAt!(p.duration))} stroke={l.color} strokeWidth="1" opacity="0.45" strokeDasharray="2 2" />
        )))}
        {lines.map((l) => l.estimate && l.estimate.length > 1 && (
          <polyline key={`e${l.key}`} className="curve-estimate" points={[...l.estimate].sort((a, b) => a.duration - b.duration).map((p) => `${x(p.duration).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} fill="none" stroke={l.color} strokeWidth="1.75" strokeDasharray="6 4" strokeLinecap="round" opacity="0.85" />
        ))}
        {lines.map((l) => l.extrapolate && l.extrapolate.length > 1 && (
          <polyline key={`x${l.key}`} className="curve-extrapolate" points={[...l.extrapolate].sort((a, b) => a.duration - b.duration).map((p) => `${x(p.duration).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} fill="none" stroke={l.color} strokeWidth="1.75" strokeDasharray="1 5" strokeLinecap="round" opacity="0.7" />
        ))}
        {lines.map((l) => {
          const sorted = [...l.points].sort((a, b) => a.duration - b.duration);
          return sorted.length > 1 && <polyline key={l.key} className="curve-line" points={sorted.map((p) => `${x(p.duration).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} fill="none" stroke={l.color} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />;
        })}
        {lines.map((l) => l.points.map((p) => <Mark key={`${l.key}${p.duration}`} shape={l.shape} x={x(p.duration)} y={y(p.value)} r={4.5} color={l.color} />))}
        {hover && <line x1={hover.mx} x2={hover.mx} y1={T} y2={H - M.b} stroke="var(--axis-strong)" />}
        {hover && lines.map((l) => l.estimateAt && (() => { const v = l.estimateAt!(hover.duration); return v >= lo && v <= hi ? <circle key={`h${l.key}`} cx={hover.mx} cy={y(v)} r={4} fill="var(--surface)" stroke={l.color} strokeWidth="2" /> : null; })())}
        {highlight && lines.filter((l) => l.key === highlight.key).flatMap((l) => l.points.filter((p) => p.duration === highlight.duration)).map((p) => (
          <circle key="highlight" className="curve-highlight" cx={x(p.duration)} cy={y(p.value)} r={10} fill="none" stroke="var(--text)" strokeWidth="2" />
        ))}
        {hover?.near && <circle cx={x(hover.near.p.duration)} cy={y(hover.near.p.value)} r={9} fill="none" stroke="var(--text)" strokeWidth="1.5" />}
      </svg>
      {hover && (
        <div className="tooltip" style={{ left: hover.mx > width - 300 ? hover.mx - 288 : hover.mx + 16, top: 8 }}>
          <div className="tip-value">{durationLabel(hover.duration)}</div>
          {lines.map((l) => l.estimateAt && Number.isFinite(l.estimateAt(hover.duration)) && <div key={l.key}><ItemKey shape={l.shape} color={l.color} /> {beyond(l, hover.duration) ? t('extrapolated {value}', { value: format(l.estimateAt(hover.duration)) }) : t('estimate {value}', { value: format(l.estimateAt(hover.duration)) })}</div>)}
          {hover.near && (
            <div style={{ marginTop: 4 }}>
              <div><ItemKey shape={hover.near.l.shape} color={hover.near.l.color} /> {durationLabel(hover.near.p.duration)} · {t('measured {value}', { value: format(hover.near.p.value) })}{hover.near.l.estimateAt ? ` · ${Number.isFinite(hover.near.l.estimateAt(hover.near.p.duration)) ? gap(hover.near.p.value, hover.near.l.estimateAt(hover.near.p.duration)) : t('no model of the curve describes this length')}` : ''}</div>
              <div className="muted">{hover.near.p.note}</div>
              {hover.near.p.href && <div className="muted tip-hint">{t('Click to open the run')}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
