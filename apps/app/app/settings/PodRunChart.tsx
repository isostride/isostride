'use client';

import { useEffect, useMemo, useState } from 'react';
import { Key, clock, ensureSpan, niceTicks, robustExtent, useWidth } from '@/components';
import { podStretchesInWorker, useOpenFolder, type PodStretches } from '@/lib/client';
import { SPEED_REF, ratioAt, type PodLine, type PodRun } from '@isostride/core/footpod';
import { pace as fmtPace } from '@isostride/core/format';
import { distanceStep, number, paceUnit, t, tn } from '@isostride/core/i18n';

const M = { l: 48, r: 14, t: 12, b: 30 };
const HEIGHT = 260;
/** The steps of the pace axis, s per unit of distance: the first that gives no more ticks than the room has. */
const PACE_STEPS = [5, 10, 15, 20, 30, 60, 120];
/** The pace a slope is told for: the error's change this much faster than the run's mean pace, s per unit of distance. */
const SLOPE_PACE = 10;

const COLORS = { stretch: 'var(--series-1)', own: 'var(--series-1)', model: 'var(--series-4)', used: 'var(--series-2)' };

/** An error as the runner reads it: "+6.8 %", its sign written. */
const signed = (share: number) => `${share >= 0 ? '+' : '−'}${number(Math.round(Math.abs(share) * 1000) / 10)} %`;

/**
 * A run's foot pod error against the pace (requirement "Foot pod error by pace of a run": a Stryd's error is no one
 * number but goes with the pace): each straight GPS stretch of 30 s of the run as recorded, the pod's distance over the
 * GPS line at its pace; the run's own line through them, the model of the runs in the same shoes it was drawn toward,
 * and the line its correction takes (held flat past the paces it rests on, as the correction holds it). The run's mean
 * pace marked on that line. Shown in the run's window opened from its source of pace, and under its row in the pod's window.
 */
export function PodRunChart({ pod }: { pod: PodRun }) {
  const { handle } = useOpenFolder();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [stretches, setStretches] = useState<PodStretches | undefined>(undefined);
  useEffect(() => {
    const stop = new AbortController();
    setStretches(undefined);
    podStretchesInWorker(pod.id, handle, stop.signal).then(setStretches).catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setStretches(null);
    });
    return () => stop.abort();
  }, [pod.id, handle]);

  // The line the run's speed takes: the one its file holds, else the one judged (the correction switched off).
  const applied = pod.applied?.line ?? null;
  const used = applied ?? pod.judged?.line ?? null;
  const model = pod.judged?.model ?? null;
  const own = pod.own;
  const error = pod.applied?.error ?? pod.judged?.error ?? null;

  const drawn = useMemo(() => {
    if (!stretches?.length) return null;
    const unit = distanceStep();
    const paceOf = (v: number) => unit / v;
    const paces = stretches.map((s) => paceOf(s.v));
    const [p0, p1] = robustExtent(paces, 0.01, 0.06);
    const errs = [...stretches.map((s) => (s.ratio - 1) * 100), 0];
    for (const l of [own, model, used]) if (l) for (const p of [p0, p1]) errs.push((ratioAt(l, unit / p) - 1) * 100);
    const [e0, e1] = ensureSpan(...robustExtent(errs, 0.01, 0.08), 4);
    const w = Math.max(240, width);
    const plotW = w - M.l - M.r;
    const plotH = HEIGHT - M.t - M.b;
    // Faster to the right, as on the app's other charts of pace.
    const x = (p: number) => M.l + (1 - (Math.min(Math.max(p, p0), p1) - p0) / (p1 - p0)) * plotW;
    const y = (e: number) => M.t + (1 - (Math.min(Math.max(e, e0), e1) - e0) / (e1 - e0)) * plotH;
    const step = PACE_STEPS.find((s) => (p1 - p0) / s <= Math.max(3, plotW / 80)) ?? PACE_STEPS[PACE_STEPS.length - 1];
    const xt: number[] = [];
    for (let p = Math.ceil(p0 / step) * step; p <= p1; p += step) xt.push(p);
    const yt = niceTicks(e0, e1, Math.max(3, Math.round(plotH / 45)));
    /** A line's path over the paces from a to b (a line in the speed is a curve in the pace); `held`: flat past its speeds, as a correction takes it. */
    const path = (l: PodLine, held: boolean) => {
      const [a, b] = held ? [p0, p1] : [Math.max(p0, paceOf(l.vMax)), Math.min(p1, paceOf(l.vMin))];
      if (b <= a) return null;
      const pts: string[] = [];
      for (let i = 0; i <= 40; i++) {
        const p = a + ((b - a) * i) / 40;
        const v = unit / p;
        const r = held ? ratioAt(l, v) : l.a + l.b * (v - SPEED_REF);
        pts.push(`${i ? 'L' : 'M'}${x(p).toFixed(1)},${y((r - 1) * 100).toFixed(1)}`);
      }
      return pts.join('');
    };
    return { w, x, y, xt, yt, paceOf, plotW, plotH, path };
  }, [stretches, own, model, used, width]);

  // How the error goes with the pace at the run's mean: its change SLOPE_PACE faster.
  const slope = used && pod.speed > 0 ? (() => {
    const unit = distanceStep();
    const faster = unit / (unit / pod.speed - SLOPE_PACE);
    return ratioAt(used, faster) - ratioAt(used, pod.speed);
  })() : null;

  return (
    <div ref={ref} className="pod-run-chart">
      {stretches === undefined ? <p className="muted small" role="status">{t('Reading the run’s straight stretches…')}</p>
        : !drawn ? <p className="chart-note">{stretches === null ? t('The run’s file could not be read.') : t('No straight GPS stretch in this run: its error comes from the model of the runs in the same shoes.')}</p>
        : (<>
          <p className="muted small tnum pod-run-head">
            {tn(stretches!.length, '{n} straight stretch of 30 s', '{n} straight stretches of 30 s')}
            {error !== null && <> · {t('at the mean pace {pace} {unit}: {error}', { pace: fmtPace(pod.speed), unit: paceUnit(), error: signed(error) })}</>}
            {slope !== null && Math.abs(slope) >= 0.0005 && <> · {t('{change} for each {seconds} s {unit} faster', { change: signed(slope), seconds: number(SLOPE_PACE), unit: paceUnit() })}</>}
          </p>
          <div className="chart-legend">
            <Key kind="dot" color={COLORS.stretch} label={t('Stretch: the pod against the GPS')} />
            {own && <Key color={COLORS.own} label={t('This run’s own line')} />}
            {model && <Key color={COLORS.model} label={t('Model: runs in the same shoes')} />}
            {used && <Key color={COLORS.used} label={applied ? t('Correction applied') : t('Correction judged, not applied')} />}
          </div>
          <svg width={drawn.w} height={HEIGHT} role="img" aria-label={t('Foot pod error against the pace')} style={{ display: 'block' }}>
            <rect x={M.l} y={M.t} width={drawn.plotW} height={drawn.plotH} rx={8} fill="var(--surface-2)" fillOpacity={0.6} />
            {drawn.yt.map((v) => (
              <g key={`y${v}`}>
                <line x1={M.l} x2={M.l + drawn.plotW} y1={drawn.y(v)} y2={drawn.y(v)} stroke={v === 0 ? 'var(--axis)' : 'var(--grid)'} />
                <text x={M.l - 6} y={drawn.y(v) + 3.5} fontSize="10" textAnchor="end" fill="var(--muted)" className="tnum">{v > 0 ? '+' : ''}{number(v)} %</text>
              </g>
            ))}
            {drawn.xt.map((p) => (
              <g key={`x${p}`}>
                <line x1={drawn.x(p)} x2={drawn.x(p)} y1={M.t} y2={M.t + drawn.plotH} stroke="var(--grid)" />
                <text x={drawn.x(p)} y={M.t + drawn.plotH + 15} fontSize="10" textAnchor="middle" fill="var(--muted)" className="tnum">{clock(p)}</text>
              </g>
            ))}
            <text x={M.l + drawn.plotW} y={M.t + drawn.plotH + 28} fontSize="10" textAnchor="end" fill="var(--text-2)">{t('Pace {unit}', { unit: paceUnit() })}</text>
            <text x={M.l + 6} y={M.t + 12} fontSize="10" fill="var(--text-2)">{t('The pod’s distance against the GPS')}</text>
            {stretches!.map((s) => (
              <circle key={s.t} className="pod-stretch" cx={drawn.x(drawn.paceOf(s.v))} cy={drawn.y((s.ratio - 1) * 100)} r={3} fill={COLORS.stretch} fillOpacity={0.35}>
                <title>{`${clock(s.t)} · ${fmtPace(s.v)} ${paceUnit()} · ${signed(s.ratio - 1)}`}</title>
              </circle>
            ))}
            {model && <path d={drawn.path(model, false) ?? ''} fill="none" stroke={COLORS.model} strokeWidth="2" strokeDasharray="6 4" />}
            {own && <path d={drawn.path(own, false) ?? ''} fill="none" stroke={COLORS.own} strokeWidth="2" strokeDasharray="2 3" />}
            {used && <path className="pod-used" d={drawn.path(used, true) ?? ''} fill="none" stroke={COLORS.used} strokeWidth="2.5" />}
            {used && error !== null && pod.speed > 0 && (
              <circle cx={drawn.x(drawn.paceOf(pod.speed))} cy={drawn.y(error * 100)} r={5} fill="var(--surface)" stroke={COLORS.used} strokeWidth="2.5">
                <title>{t('at the mean pace {pace} {unit}: {error}', { pace: fmtPace(pod.speed), unit: paceUnit(), error: signed(error) })}</title>
              </circle>
            )}
          </svg>
        </>)}
    </div>
  );
}
