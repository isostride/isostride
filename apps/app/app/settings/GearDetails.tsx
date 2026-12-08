'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { columnPath, useWidth } from '@/components';
import { duration, pace } from '@/lib/format';
import type { Gear } from '@/lib/gear';
import { dateText, distanceText, distanceUnit, number, t, tn, toDistance } from '@/lib/i18n';
import type { IndexedRun } from '@/lib/kernel';
import { FootpodCard, type FootpodState } from './FootpodCard';

/** The distance most running shoes last, from and to (m): the shoes' bar of wear is drawn against it. */
const SHOE_LIFE: [number, number] = [500_000, 800_000];
/** The months the chart shows at most, the last ones. */
const MONTHS = 24;
const CHART_HEIGHT = 120;

/** A run's gear of a kind, by its id. */
const carries = (r: IndexedRun, g: Gear) => (g.type === 'shoes' ? r.shoesId : g.type === 'hrSensor' ? r.hrSensorId : r.footPodId) === g.id;
const day = (iso: string) => dateText(iso, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * What is known of a piece of gear, under its fields in its one window (the runner's "chce miec mozliwosc klikniacia na
 * sperzecie i zobaczenia w popupie roznych danych zwiaznych ... gdy klikne na stryd pojawia sie [its accuracy], gdy klikne
 * na but pojawia sie przebieg", and "mam teraz 2 tryby edycji ... bezsensu": one window, its fields and its data): its
 * runs, distance and time, the distance of each month, its last runs; a pair of shoes its wear against the distance
 * shoes last; a foot pod its accuracy against the GPS.
 */
export function GearDetails({ gear, colour, runs, pod, busy }: {
  gear: Gear;
  colour: string;
  /** every run of the folder (the index with its context) */
  runs: IndexedRun[];
  /** the foot pods' state, for a foot pod's accuracy */
  pod: FootpodState | undefined;
  busy: boolean;
}) {
  const mine = useMemo(() => runs.filter((r) => carries(r, gear)).sort((a, b) => a.startTime.localeCompare(b.startTime)), [runs, gear]);
  const distance = mine.reduce((n, r) => n + r.distance, 0);
  const time = mine.reduce((n, r) => n + r.duration, 0);
  const last = mine[mine.length - 1];

  return (
    <div className="gear-details">
      {mine.length === 0 ? (
        <p className="gear-empty muted">{t('No run falls on its dates yet. Runs get the gear in use on their day.')}</p>
      ) : (<>
        <dl className="gear-figures">
          <div className="gear-figure lead"><dt>{t('Distance')}</dt><dd>{distanceText(distance, 0)}</dd></div>
          <div className="gear-figure"><dt>{t('Runs')}</dt><dd>{number(mine.length)}</dd></div>
          <div className="gear-figure"><dt>{t('Time')}</dt><dd>{duration(time)}</dd></div>
          <div className="gear-figure"><dt>{t('Last run')}</dt><dd>{day(last.startTime)}</dd></div>
        </dl>
        {gear.type === 'shoes' && <ShoeWear distance={distance} colour={colour} />}
        <MonthChart runs={mine} colour={colour} />
      </>)}

      {gear.type === 'footPod' && pod && (
        <section className="gear-dialog-section" aria-labelledby="gear-pod-title">
          <h3 id="gear-pod-title">{t('Accuracy against the GPS')}</h3>
          <FootpodCard initial={pod} busy={busy} podId={gear.id} />
        </section>
      )}

      {mine.length > 0 && (
        <section className="gear-dialog-section" aria-labelledby="gear-runs-title">
          <h3 id="gear-runs-title">{t('Last runs')}</h3>
          <div className="gear-runs">
            {[...mine].reverse().slice(0, 6).map((r) => (
              <Link key={r.id} className="run-tile gear-run" href={`/run?id=${r.id}`}>
                <span className="muted">{day(r.startTime)}</span>
                <b>{r.title ?? distanceText(r.distance, 1)}</b>
                <span className="muted">{r.title ? `${distanceText(r.distance, 1)} · ` : ''}{duration(r.duration)} · {pace(r.avgSpeed)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** A pair of shoes' distance against the distance most shoes last: the bar fills to its end at the longer one. */
function ShoeWear({ distance, colour }: { distance: number; colour: string }) {
  const [early, late] = SHOE_LIFE;
  const share = Math.min(distance / late, 1);
  const state = distance >= late ? 'worn' : distance >= early ? 'late' : 'fresh';
  return (
    <div className={`shoe-wear ${state}`}>
      <div className="shoe-wear-head">
        <span>{state === 'worn' ? t('Past the distance most shoes last') : state === 'late' ? t('Within the distance most shoes last') : t('{left} before most shoes start to wear', { left: distanceText(early - distance, 0) })}</span>
        <span className="muted small">{t('Most running shoes last {from}–{to}', { from: number(toDistance(early), 0), to: distanceText(late, 0) })}</span>
      </div>
      <div className="shoe-wear-bar" role="meter" aria-valuemin={0} aria-valuemax={toDistance(late)} aria-valuenow={Math.round(toDistance(distance))} aria-label={t('Distance of the shoes')}>
        <i style={{ width: `${share * 100}%`, ['--tone' as string]: colour }} />
        <span className="shoe-wear-mark" style={{ left: `${(early / late) * 100}%` }} />
      </div>
    </div>
  );
}

/** The distance of each month the gear was used in, the last MONTHS of them, a month's figures under the pointer. */
function MonthChart({ runs, colour }: { runs: IndexedRun[]; colour: string }) {
  const [box, W] = useWidth<HTMLDivElement>(640);
  const [hover, setHover] = useState<number | null>(null);
  const months = useMemo(() => {
    const key = (iso: string) => iso.slice(0, 7);
    const by = new Map<string, { distance: number; count: number }>();
    for (const r of runs) { const m = by.get(key(r.startTime)) ?? { distance: 0, count: 0 }; m.distance += r.distance; m.count++; by.set(key(r.startTime), m); }
    const out: { month: string; distance: number; count: number }[] = [];
    const [y0, m0] = key(runs[0].startTime).split('-').map(Number);
    const [y1, m1] = key(runs[runs.length - 1].startTime).split('-').map(Number);
    for (let y = y0, m = m0; y < y1 || (y === y1 && m <= m1); m === 12 ? (y++, m = 1) : m++) {
      const k = `${y}-${String(m).padStart(2, '0')}`;
      out.push({ month: k, ...(by.get(k) ?? { distance: 0, count: 0 }) });
    }
    return out.slice(-MONTHS);
  }, [runs]);
  const H = CHART_HEIGHT;
  const max = Math.max(...months.map((m) => m.distance), 1);
  const bw = W / months.length;
  const label = (k: string, long = false) => dateText(`${k}-15T12:00:00`, long ? { month: 'long', year: 'numeric' } : { month: 'short' });
  const every = Math.ceil(months.length / Math.max(1, Math.floor(W / 44)));
  return (
    <section className="gear-dialog-section" aria-labelledby="gear-months-title">
      <h3 id="gear-months-title">{t('Distance by month')}</h3>
      <div ref={box} className="gear-months">
        <svg width={W} height={H + 18} role="img" aria-label={months.map((m) => `${label(m.month, true)} ${number(toDistance(m.distance), 0)} ${distanceUnit()}`).join(', ')} onMouseLeave={() => setHover(null)}>
          <line x1={0} x2={W} y1={H} y2={H} stroke="var(--axis)" strokeWidth="1" />
          {months.map((m, i) => {
            const h = (m.distance / max) * (H - 18);
            const w = Math.min(28, bw * 0.64);
            return (
              <g key={m.month} onMouseEnter={() => setHover(i)}>
                <rect x={i * bw} y={0} width={bw} height={H} fill="transparent" />
                {m.distance > 0 && <path d={columnPath(i * bw + (bw - w) / 2, w, H - h, H)} fill={colour} opacity={hover === null || hover === i ? 0.9 : 0.35} />}
                {(i % every === 0 || i === months.length - 1) && <text x={i * bw + bw / 2} y={H + 13} fontSize="9.5" textAnchor="middle" fill="var(--muted)">{label(m.month)}</text>}
              </g>
            );
          })}
          {hover !== null && (() => {
            const m = months[hover];
            const x = Math.min(W - 90, Math.max(90, hover * bw + bw / 2));
            return <text x={x} y={11} fontSize="11" fontWeight="600" textAnchor="middle" fill="var(--text)" stroke="var(--surface)" strokeWidth="3" paintOrder="stroke">{label(m.month, true)} · {distanceText(m.distance, 0)} · {tn(m.count, '{n} run', '{n} runs')}</text>;
          })()}
        </svg>
      </div>
    </section>
  );
}
