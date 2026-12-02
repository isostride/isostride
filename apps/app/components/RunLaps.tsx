'use client';

import { useMemo, useState, type MouseEvent } from 'react';
import { END_SECONDS, RECOVERY_SECONDS, lapTrend } from '@/lib/blocks';
import { number, t } from '@/lib/i18n';
import { TipRow, useWidth } from './chartKit';
import { namesWidth, type RunLine } from './RunChart';

/** The room at the right, under the bands for the laps' numbers, between two bands, over a band's bars, px. */
const RIGHT = 14;
const AXIS = 22;
const GAP = 12;
/** Room over a band's bars: its line of how the work laps moved, then the values over the bars, clear of it. */
const HEAD = 30;
/** The gutter at the left: as the distribution's, as wide as the longest name. */
const leftOf = (lines: RunLine[]) => Math.max(68, 10 + 8 + 6 + namesWidth(lines) + 8);
/**
 * Each band keeps this height at least, so that its bars, their values and its trend's line fit: the chart grows past the height
 * asked (a laptop's window, the statistics under the chart, gave a band 40 px and its labels ran into each other); on a phone more.
 */
const BAND = 72;
const PHONE = 560;
const PHONE_BAND = 96;
/** The row of the switch of what a bar is, over the bands, px. */
const BAR = 36;

/**
 * The laps of a run one by one (the runner's "brakuje mozliwosci porownywania lapow w biegu", "ok zrob b"): each metric in a band
 * of its own, a bar a lap, its average there; the work laps in the metric's colour, the rest between them greyed out; a dashed line
 * through the work laps and, over the band, how the metric moved from the first to the last of them. A lap pointed at tells its
 * values; clicked, it is selected, as in the list of laps.
 */
export function RunLaps({ lines, laps, labels, part, values, work, recovery, end, onEnd, height: asked, selected, onPick }: {
  lines: RunLine[];
  /** the laps shown, of the selection: each its index among the run's */
  laps: number[];
  /** each lap's name: its number, distance and time */
  labels: string[];
  /** each lap shown cut by the selection: its values those of the part in it */
  part: boolean[];
  /** each line's average in each lap, in the line's units (pace in s/km); null where it has none */
  values: (number | null)[][];
  /** the laps of the work (lib/blocks workLaps) */
  work: boolean[];
  /** of a rest after a work lap, how far the heart rate fell over its first minute, bpm (lib/blocks hrRecovery); else null */
  recovery: (number | null)[];
  /** each bar a lap's end (its last 30 s), not its mean (the runner's "w interwalach wazne nie jest srednie tetno tylko tetno z
   * ostatnich 30 sekund") */
  end: boolean;
  onEnd: (end: boolean) => void;
  height: number;
  /** the lap selected, of those shown, -1 with none */
  selected: number;
  onPick: (lap: number) => void;
}) {
  const [box, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const least = width && width < PHONE ? PHONE_BAND : BAND;
  const height = Math.max(asked - BAR, AXIS + lines.length * least + (lines.length - 1) * GAP);
  const n = labels.length;
  const LEFT = leftOf(lines);
  const plotW = Math.max(0, width - LEFT - RIGHT);
  const slot = n ? plotW / n : 0;
  const bandH = lines.length ? (height - AXIS - (lines.length - 1) * GAP) / lines.length : height;
  const cx = (i: number) => LEFT + (i + 0.5) * slot;

  const bands = useMemo(() => lines.map((line, k) => {
    const vals = values[k] ?? [];
    const b0 = k * (bandH + GAP);
    const base = b0 + bandH;
    // In "better" terms, so that the taller bar is the better lap (a faster pace a taller one).
    const good = (v: number) => (line.invert ? -v : v);
    const scale = vals.filter((v, i): v is number => v !== null && (work[i] || !work.some(Boolean)));
    if (!scale.length) return { line, b0, base, bars: [], trend: null, y: () => base };
    const gs = scale.map(good);
    let [gl, gh] = [Math.min(...gs), Math.max(...gs)];
    const span = Math.max(gh - gl, line.minSpan * 0.5, Math.abs(gh) * 0.01);
    // Room under the lowest work lap, so that its bar is still a bar, and over the highest for its value.
    gl -= span * 0.9;
    gh += span * 0.35;
    const top = b0 + HEAD;
    const y = (v: number) => base - Math.min(1, Math.max(0.03, (good(v) - gl) / (gh - gl))) * (base - top);
    const bars = vals.flatMap((v, i) => (v === null ? [] : [{ i, v, y: y(v), work: work[i] }]));
    return { line, b0, base, bars, trend: lapTrend(vals, work), y };
  }), [lines, values, work, bandH]);

  const firstWork = work.indexOf(true);
  const lastWork = work.lastIndexOf(true);
  const barW = Math.max(2, Math.min(42, slot * 0.68));
  const every = slot >= 22 ? 1 : Math.ceil(22 / Math.max(1, slot));
  const at = (mx: number) => { const i = Math.floor((mx - LEFT) / (slot || 1)); return i >= 0 && i < n ? i : null; };
  const point = (e: MouseEvent<SVGSVGElement>) => setHover(at(e.clientX - e.currentTarget.getBoundingClientRect().left));
  const sign = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '');

  return (
    <div ref={box} className="run-laps" style={{ position: 'relative' }}>
      <div className="laps-bar" style={{ height: BAR }}>
        <div className="segmented" role="radiogroup" aria-label={t('Each lap by')}>
          {([[false, t('Average')], [true, t('End')]] as const).map(([k, l]) => (
            <button key={String(k)} type="button" role="radio" aria-checked={end === k} className={end === k ? 'on' : ''} onClick={() => onEnd(k)}
              title={k ? t("Each lap's last {n} s of movement (of a lap under a minute, its second half): in intervals the heart rate at the end of a rep says more than its mean", { n: END_SECONDS }) : t("Each lap's mean; the pace the watch's")}>{l}</button>
          ))}
        </div>
      </div>
      <svg width={width} height={height} role="img" aria-label={t('Laps · {metrics}', { metrics: lines.map((l) => l.title).join(', ') })} style={{ display: 'block', cursor: n ? 'pointer' : undefined }}
        onMouseMove={point} onMouseLeave={() => setHover(null)} onClick={(e) => { const i = at(e.clientX - e.currentTarget.getBoundingClientRect().left); if (i !== null) onPick(i); }}>
        {bands.map((d) => (
          <g key={d.line.key} className="laps-band" data-metric={d.line.key}>
            <rect x={LEFT} y={d.b0} width={plotW} height={bandH} rx={8} fill="var(--surface-2)" fillOpacity={0.6} />
            <rect x={10} y={d.b0 + 6} width={8} height={2.5} rx={1.25} fill={d.line.color} />
            <text x={LEFT - 8} y={d.b0 + 10} fontSize="10" fontWeight="600" textAnchor="end" fill="var(--text-2)">{d.line.short}</text>
            {selected >= 0 && <rect x={LEFT + selected * slot} y={d.b0} width={slot} height={bandH} fill="var(--accent)" fillOpacity={0.12} />}
            {hover !== null && <rect x={LEFT + hover * slot} y={d.b0} width={slot} height={bandH} fill="var(--text)" fillOpacity={0.05} />}
            {!d.bars.length && <text x={LEFT + plotW / 2} y={d.b0 + bandH / 2} fontSize="11" textAnchor="middle" fill="var(--muted)">{t('no data here')}</text>}
            {d.bars.map((b) => (
              <g key={b.i} className={`lap-bar-v${b.work ? ' work' : ''}${part[b.i] ? ' part' : ''}`} data-lap={laps[b.i] + 1}>
                <rect x={cx(b.i) - barW / 2} y={b.y} width={barW} height={Math.max(1, d.base - b.y)} rx={2} fill={b.work ? d.line.color : 'var(--muted)'} fillOpacity={b.work ? (part[b.i] ? 0.45 : 0.85) : 0.3} stroke={part[b.i] ? d.line.color : undefined} strokeDasharray={part[b.i] ? '3 2' : undefined} />
                {slot >= 30 && <text x={cx(b.i)} y={b.y - 4} fontSize="9.5" textAnchor="middle" fill={b.work ? 'var(--text-2)' : 'var(--muted)'} className="tnum">{d.line.tick(b.v)}</text>}
              </g>
            ))}
            {/* The heart rate's fall over the first minute of each rest after a rep, over its bar. */}
            {d.line.key === 'heartRate' && slot >= 30 && d.bars.map((b) => recovery[b.i] !== null && recovery[b.i] !== undefined && (
              <text key={`r${b.i}`} className="laps-recovery" x={cx(b.i)} y={b.y - 16} fontSize="9.5" fontWeight="600" textAnchor="middle" fill="var(--text-2)">↓{Math.round(recovery[b.i]!)}</text>
            ))}
            {d.trend && firstWork >= 0 && (
              <g className="laps-trend">
                <line x1={cx(firstWork)} x2={cx(lastWork)} y1={d.y(d.trend.first)} y2={d.y(d.trend.last)} stroke="var(--text)" strokeWidth="1.25" strokeDasharray="5 3" />
                <text x={LEFT + plotW - 8} y={d.b0 + 13} fontSize="10.5" textAnchor="end" fill="var(--text)" stroke="var(--surface)" strokeWidth="3" paintOrder="stroke" className="tnum">
                  {t('Work laps {from} → {to} ({change} %)', { from: d.line.format(d.trend.first), to: d.line.format(d.trend.last), change: `${sign(d.trend.change)}${number(Math.abs(d.trend.change), 1)}` })}
                </text>
              </g>
            )}
          </g>
        ))}
        {labels.map((_, i) => i % every === 0 && (
          <text key={i} x={cx(i)} y={height - 7} fontSize="10" textAnchor="middle" fill={work[i] ? 'var(--text-2)' : 'var(--muted)'} fontWeight={i === selected ? 700 : undefined} className="tnum">{laps[i] + 1}</text>
        ))}
      </svg>
      {hover !== null && (
        <div className="tooltip" style={{ left: cx(hover) > width - 240 ? cx(hover) - 14 : cx(hover) + 14, top: BAR + 8, transform: cx(hover) > width - 240 ? 'translateX(-100%)' : undefined }}>
          <div className="tip-head"><b>{labels[hover]}</b>{!work[hover] && <span className="muted"> · {t('rest')}</span>}{part[hover] && <span className="muted"> · {t('its part in the selection')}</span>}</div>
          {lines.map((l, k) => { const v = values[k]?.[hover]; return v === null || v === undefined ? null : <TipRow key={l.key} color={l.color} label={end ? t('{metric} at the end', { metric: l.title }) : l.title} value={l.format(v)} />; })}
          {recovery[hover] !== null && recovery[hover] !== undefined && <TipRow color="var(--muted)" label={t('Heart rate fall in {n} s', { n: RECOVERY_SECONDS })} value={`${Math.round(recovery[hover]!)} bpm`} />}
        </div>
      )}
    </div>
  );
}
