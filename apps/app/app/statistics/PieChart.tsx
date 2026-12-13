'use client';

import { useState } from 'react';
import { number, t } from '@isostride/core/i18n';

/** One part of a whole: its name, its value, its colour. */
export interface PieSlice {
  key: string;
  label: string;
  value: number;
  color: string;
}

const SIZE = 184;
const R = SIZE / 2;
/** The hole of the ring, a share of its radius: the whole written in it. */
const HOLE = 0.6;
/** The surface gap between slices, px. */
const GAP = 2;

/** The path of a ring's slice from one angle to another (radians, clockwise from the top). */
function arc(a0: number, a1: number, outer: number, inner: number): string {
  const p = (a: number, r: number) => `${(R + r * Math.sin(a)).toFixed(2)},${(R - r * Math.cos(a)).toFixed(2)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(a0, outer)}A${outer},${outer} 0 ${large} 1 ${p(a1, outer)}L${p(a1, inner)}A${inner},${inner} 0 ${large} 0 ${p(a0, inner)}Z`;
}

/**
 * A ring of the parts of a whole (a sum or a count split by members): each slice its share, the whole in the middle, and
 * beside it the parts listed with their value and share; a part pointed at, in the ring or in the list, stands out.
 */
export function PieChart({ label, slices, format }: { label: string; slices: PieSlice[]; format: (v: number) => string }) {
  const [hover, setHover] = useState<string | null>(null);
  const parts = slices.filter((s) => s.value > 0);
  const total = parts.reduce((a, s) => a + s.value, 0);
  if (!parts.length || total <= 0) return <div className="muted small" style={{ padding: 12 }}>{t('No data yet.')}</div>;
  let at = 0;
  const drawn = parts.map((s) => {
    const a0 = (at / total) * 2 * Math.PI;
    at += s.value;
    const a1 = (at / total) * 2 * Math.PI;
    return { s, a0, a1 };
  });
  const shown = hover ? parts.find((s) => s.key === hover) : undefined;
  const share = (v: number) => `${number((v / total) * 100, v / total < 0.1 ? 1 : 0)}%`;
  return (
    <figure className="pie-chart" aria-label={label} onMouseLeave={() => setHover(null)}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label}>
        {drawn.map(({ s, a0, a1 }) => {
          // A lone part is the whole ring; the rest are parted by a surface gap.
          const gap = parts.length > 1 ? GAP / R : 0;
          const d = a1 - a0 >= 2 * Math.PI - 1e-9 ? arc(0, Math.PI, R - 1, R * HOLE) + arc(Math.PI, 2 * Math.PI, R - 1, R * HOLE) : arc(a0 + gap / 2, Math.max(a0 + gap / 2, a1 - gap / 2), R - 1, R * HOLE);
          return <path key={s.key} className="pie-slice" d={d} fill={s.color} opacity={hover && hover !== s.key ? 0.4 : 1} onMouseEnter={() => setHover(s.key)} />;
        })}
        <text x={R} y={R - 4} textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--text)" className="tnum">{format(shown ? shown.value : total)}</text>
        <text x={R} y={R + 14} textAnchor="middle" fontSize="11" fill="var(--muted)">{shown ? share(shown.value) : t('in all')}</text>
      </svg>
      <table className="pie-legend">
        <tbody>
          {parts.map((s) => (
            <tr key={s.key} className={hover === s.key ? 'on' : undefined} onMouseEnter={() => setHover(s.key)}>
              <th scope="row"><i className="key-dot" style={{ background: s.color }} aria-hidden="true" />{s.label}</th>
              <td className="num tnum">{format(s.value)}</td>
              <td className="num tnum muted">{share(s.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
