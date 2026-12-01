'use client';

import { useMemo } from 'react';
import { ensureSpan, niceTicks, robustExtent, useWidth } from './chartKit';
import { t } from '@/lib/i18n';
import { zoneColor, zoneOf } from '@/lib/settings';
import { clock } from './chartKit';
import { namesWidth, type RunLine } from './RunChart';

/**
 * The gutter at the left (the band's name: at least 68 px, wider for a longer name, its mark at 10 px and the name clear of it:
 * "Osc. pion." ran over its mark), the room at the right, the axis under each band, px.
 */
const LEFT_LEAST = 68;
const leftOf = (lines: RunLine[]) => Math.max(LEFT_LEAST, 10 + 8 + 6 + namesWidth(lines) + 8);
const RIGHT = 14;
const AXIS = 18;
const GAP = 12;

/** Round steps of a value's axis: those of its scale (a pace's whole seconds) or 1, 2, 2.5, 5 × 10ⁿ. */
function ticksOf(lo: number, hi: number, steps: number[] | undefined, count: number): number[] {
  if (!steps?.length) return niceTicks(lo, hi, count);
  const step = steps.find((s) => (hi - lo) / s <= count) ?? steps[steps.length - 1];
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}

/**
 * The distribution of each metric shown on the Run screen (the runner's "1. distribution .... dystrybucja wartosci metryki ...
 * rozklad?", answered "Każda w swoim paśmie", "Tylko zaznaczenie"): a histogram in each metric's band, its bars the time spent at
 * each value over the selection (the whole run with none), coloured by the metric's zones where it has them; its average and
 * its median marked. A pace runs faster to the right.
 */
export function RunDistribution({ lines, values, avg, height }: {
  lines: RunLine[];
  /** each metric's values over the selection, a value a second */
  values: Record<string, number[]>;
  /** each metric's average as the statistics give it (a pace from the mean speed) */
  avg: Record<string, number | undefined>;
  height: number;
}) {
  const [box, width] = useWidth();
  const LEFT = leftOf(lines);
  const plotW = Math.max(0, width - LEFT - RIGHT);
  const bandH = lines.length ? (height - (lines.length - 1) * GAP) / lines.length : height;
  const bands = useMemo(() => lines.map((l, k) => {
    const vals = values[l.key] ?? [];
    const b0 = k * (bandH + GAP);
    if (!vals.length) return { line: l, b0, bars: [], ticks: [], x: (v: number) => v, med: null, mean: null };
    const [lo, hi] = ensureSpan(...robustExtent(vals, 0.01, 0.04), l.minSpan);
    // Bins about 14 px wide, 12 to 40 of them.
    const n = Math.max(12, Math.min(40, Math.round(plotW / 14)));
    const w = (hi - lo) / n;
    const counts = new Array(n).fill(0);
    for (const v of vals) counts[Math.min(n - 1, Math.max(0, Math.floor((v - lo) / w)))]++;
    const most = Math.max(...counts);
    const x = (v: number) => { const f = (Math.min(Math.max(v, lo), hi) - lo) / (hi - lo); return LEFT + (l.invert ? 1 - f : f) * plotW; };
    const inner = bandH - AXIS - 14;
    const bars = counts.map((c, i) => {
      const a = lo + i * w;
      const [x1, x2] = [x(a), x(a + w)].sort((p, q) => p - q);
      const h = most ? (c / most) * inner : 0;
      return { a, b: a + w, x: x1 + 0.5, w: Math.max(1, x2 - x1 - 1), y: b0 + 14 + inner - h, h, c, share: c / vals.length, color: l.zones?.length ? zoneColor(zoneOf(l.key, l.zones, a + w / 2), l.zones.length + 1) : l.color };
    });
    const sorted = [...vals].sort((p, q) => p - q);
    const med = sorted[Math.floor(sorted.length / 2)];
    return { line: l, b0, bars, ticks: ticksOf(lo, hi, l.steps, Math.max(3, Math.round(plotW / 90))), x, med, mean: avg[l.key] ?? vals.reduce((p, q) => p + q, 0) / vals.length };
  }), [lines, values, avg, bandH, plotW, LEFT]);

  return (
    <div ref={box} className="run-dist">
      <svg width={width} height={height} role="img" aria-label={t('Distribution · {metrics}', { metrics: lines.map((l) => l.title).join(', ') })} style={{ display: 'block' }}>
        {bands.map((d) => {
          const base = d.b0 + bandH - AXIS;
          return (
            <g key={d.line.key} className="dist-band" data-metric={d.line.key}>
              <rect x={LEFT} y={d.b0} width={plotW} height={bandH - AXIS} rx={8} fill="var(--surface-2)" fillOpacity={0.6} />
              <rect x={10} y={d.b0 + 6} width={8} height={2.5} rx={1.25} fill={d.line.color} />
              <text x={LEFT - 8} y={d.b0 + 10} fontSize="10" fontWeight="600" textAnchor="end" fill="var(--text-2)">{d.line.short}</text>
              {!d.bars.length && <text x={LEFT + plotW / 2} y={d.b0 + (bandH - AXIS) / 2} fontSize="11" textAnchor="middle" fill="var(--muted)">{t('no data here')}</text>}
              {d.bars.map((b, i) => b.c > 0 && (
                <rect key={i} className="dist-bar" x={b.x} y={b.y} width={b.w} height={b.h} rx={1.5} fill={b.color} fillOpacity={0.85}>
                  <title>{`${d.line.tick(b.a)}–${d.line.format(b.b)} · ${clock(b.c)} · ${Math.round(b.share * 100)} %`}</title>
                </rect>
              ))}
              {d.mean !== null && (
                <g className="dist-avg">
                  <line x1={d.x(d.mean)} x2={d.x(d.mean)} y1={d.b0 + 12} y2={base} stroke="var(--text)" strokeWidth="1.25" strokeDasharray="5 3" />
                  <text x={d.x(d.mean) + 4} y={d.b0 + 22} fontSize="10" fill="var(--text)" stroke="var(--surface)" strokeWidth="3" paintOrder="stroke">{t('avg {value}', { value: d.line.format(d.mean) })}</text>
                </g>
              )}
              {d.med !== null && (
                <g className="dist-median">
                  <line x1={d.x(d.med)} x2={d.x(d.med)} y1={d.b0 + 12} y2={base} stroke="var(--muted)" strokeWidth="1" strokeDasharray="2 3" />
                  <text x={d.x(d.med) + 4} y={d.b0 + 34} fontSize="10" fill="var(--text-2)" stroke="var(--surface)" strokeWidth="3" paintOrder="stroke">{t('median {value}', { value: d.line.format(d.med) })}</text>
                </g>
              )}
              <line x1={LEFT} x2={LEFT + plotW} y1={base} y2={base} stroke="var(--axis)" />
              {d.ticks.map((v) => <text key={v} x={d.x(v)} y={base + 13} fontSize="10" textAnchor="middle" fill="var(--muted)" className="tnum">{d.line.tick(v)}</text>)}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
