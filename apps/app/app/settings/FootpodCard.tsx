'use client';

import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useOpenFolder } from '@/lib/client';
import { podSummary, shoeSummary, strydDays, type FootpodFile, type PodBasis, type PodJudgement, type PodRun } from '@isostride/core/footpod';
import { PATHS, readJson } from '@isostride/core/fs';
import { readGear, type Gear } from '@isostride/core/gear';
import { dateText, number, t, tn } from '@isostride/core/i18n';
import { dayOfTime } from '@isostride/core/kernel';
import { readSettings } from '@isostride/core/settings';
import { PodRunChart } from './PodRunChart';

/** What the card shows: every run as its foot pod was judged, the pods of the gear, whether the correction is on. */
export interface FootpodState { runs: PodRun[]; pods: Gear[]; on: boolean; shoes?: Gear[] }

/** The runs (derived/footpod.json), the gear's pods and the correction's setting, read before the Gears tab draws the card (layout shift 0). */
export async function readFootpod(folder: Parameters<typeof readSettings>[0]): Promise<FootpodState> {
  const [file, settings, gear] = await Promise.all([readJson<FootpodFile>(folder, PATHS.footpod), readSettings(folder), readGear(folder)]);
  return { runs: file?.runs ?? [], pods: gear.filter((g) => g.type === 'footPod'), on: settings.podCorrection === true, shoes: gear.filter((g) => g.type === 'shoes') };
}

/** An error as the runner reads it: "+6.8 %", a share to a tenth of a percent, its sign written. */
export const percent = (share: number | null) => (share === null ? '–' : `${share >= 0 ? '+' : '−'}${number(Math.round(Math.abs(share) * 1000) / 10)} %`);

/** How much to change the factor in the watch, as the runner reads it: "raise by 0.8 %", "lower by 7.4 %", "keep" within 0.2 %. */
const changeText = (c: number | null): string => {
  if (c === null) return '–';
  const by = `${number(Math.round(Math.abs(c) * 1000) / 10)} %`;
  return Math.abs(c) < 0.002 ? t('keep') : c > 0 ? t('raise by {by}', { by }) : t('lower by {by}', { by });
};

/** What a run's speed was judged by, as the runner reads it. */
export const basisText = (b: PodBasis): string =>
  b === 'gps' ? t('the GPS') : b === 'model' ? t('the model') : b === 'gpsSpeed' ? t('speed from GPS, not corrected') : b === 'watch' ? t('the watch, no pod') : '–';

/** Whether a run's file holds the correction it is judged to take, by what the pipeline wrote. */
const waiting = (r: PodRun, on: boolean) => {
  const wants = on && !!r.judged && (r.judged.basis === 'gps' || r.judged.basis === 'model');
  return wants !== !!r.applied || (wants && r.applied?.podId !== r.judged?.podId);
};

/**
 * A foot pod's accuracy, in its window opened from the gear (need "Foot pod accuracy": the pod overstates, yet speed,
 * distance and other metrics come from it, so its accuracy is judged run by run and Settings may recompute every metric;
 * the window opens when the pod is clicked): the pod with each
 * watch judged against the GPS of its runs' straight stretches (core/footpod), or by the runner's calibration factor; each
 * run with its error and basis, and whether it is corrected (the switch is among the pod's fields: requirement "Foot pod
 * correction in Settings").
 */
export function FootpodCard({ initial, busy, podId }: { initial: FootpodState; busy: boolean; podId: string }) {
  const { folder } = useOpenFolder();
  const [state, setState] = useState<FootpodState>(initial);
  const read = useCallback(async () => setState(await readFootpod(folder)), [folder]);
  // Read again when a save of the gear ends: the window drew it whole at first, from what the tab read.
  useEffect(() => { if (!busy) read().catch(() => undefined); }, [read, busy]);
  const { on } = state;
  const runs = useMemo(() => state.runs.filter((r) => r.judged?.podId === podId), [state.runs, podId]);
  const judged = useMemo(() => new Map(runs.map((r): [string, PodJudgement] => [r.id, { ...(r.judged ?? { basis: 'none', podId: null, error: null }), line: null }])), [runs]);
  const summary = useMemo(() => podSummary(runs, judged), [runs, judged]);
  const pending = runs.filter((r) => waiting(r, on)).length;
  const [shown, setShown] = useState(10);
  // The run whose error against the pace is shown under its row.
  const [open, setOpen] = useState<string | null>(null);
  // Each pair of shoes apart (a pod's calibration depends on the shoes, each pair its own; only the shoes split, the error from the GPS).
  const byShoes = useMemo(() => shoeSummary(state.runs, podId), [state.runs, podId]);
  const shoeName = (id: string | null) => (id ? state.shoes?.find((s) => s.id === id)?.name ?? '–' : t('no shoes'));
  const watches = new Set(byShoes.map((s) => s.device)).size;


  return (
    <div className="footpod-panel">
      <p className="muted small">{t('Each run is checked against the GPS on straight stretches, where the GPS line is the distance run; a run with too few is judged by the runs in the same shoes nearest in time. Each pair of shoes apart: a change of the factor in the watch shows as a smaller error.')}</p>
      {summary.length === 0 ? (
        <p className="muted small">{t('No run falls on the days of your foot pod.')}</p>
      ) : (<>
        <div className="footpod-watch-cards">
          {summary.map((w) => (
            <div key={w.device} className="footpod-watch">
              <div className="footpod-watch-head"><b>{w.device}</b><span className="muted small">{tn(w.runs, '{n} run', '{n} runs')}</span></div>
              <div className="footpod-error" title={t('The pod’s distance over the GPS’s, the median of the runs: + too long')}>{percent(w.error)}</div>
              <div className="muted small">{w.error === null ? t('nothing to judge by') : w.error >= 0 ? t('too long against the GPS') : t('too short against the GPS')}</div>
              <dl className="footpod-bases">
                <div><dt>{t('By the GPS')}</dt><dd>{number(w.gps)}</dd></div>
                <div><dt>{t('By the model')}</dt><dd>{number(w.model)}</dd></div>
                {w.gpsSpeed > 0 && <div title={t('Runs whose watch took the speed from the GPS: nothing to correct')}><dt>{t('Speed from GPS')}</dt><dd>{number(w.gpsSpeed)}</dd></div>}
              </dl>
            </div>
          ))}
        </div>
        {byShoes.length > 0 && (
          <div className="table-scroll footpod-shoes" tabIndex={0} role="region" aria-label={t('Foot pod by shoes')}>
          <table className="data">
            <thead><tr><th>{t('Shoes')}</th><th className="num">{t('Runs')}</th><th className="num" title={t('The median of the last 10 runs since the last change of the pod’s level: + too long')}>{t('Error now')}</th><th className="num" title={t('How much to change the factor set in the watch for these shoes for the distance to be the GPS’s (a higher factor, a longer distance)')}>{t('Factor in the watch')}</th></tr></thead>
            <tbody>{byShoes.map((s) => (
              <tr key={`${s.device}|${s.shoesId}`}>
                <td>{shoeName(s.shoesId)}{watches > 1 && <span className="muted small"> {s.device}</span>}</td>
                <td className="num">{number(s.runs)}</td>
                <td className="num strong">{percent(s.error)}</td>
                <td className="num">{changeText(s.change)}</td>
              </tr>
            ))}</tbody>
          </table>
          </div>
        )}
        {pending > 0 && !busy && <p className="banner warn">{tn(pending, 'Not applied yet to {n} run.', 'Not applied yet to {n} runs.')}</p>}
        <details className="footpod-runs">
          <summary>{t('Each run ({n})', { n: number(runs.length) })}</summary>
          <div className="table-scroll" tabIndex={0} role="region" aria-label={t('Foot pod of each run')}>
          <table className="data">
            <thead><tr><th>{t('Run')}</th><th className="num" title={t('At the run’s mean pace')}>{t('Error')}</th><th>{t('Judged by')}</th><th className="num" title={t('Straight GPS stretches of 30 s the run’s error rests on')}>{t('Stretches')}</th><th className="num" title={t('How far the stretches lie from the run’s line, the median')}>{t('Spread')}</th><th>{t('Corrected')}</th><th><span className="sr-only">{t('Error against the pace')}</span></th></tr></thead>
            <tbody>{[...runs].reverse().slice(0, shown).map((r) => (
              <Fragment key={r.id}>
              <tr>
                <td><Link href={`/run?id=${r.id}`}>{dateText(r.startTime, { day: 'numeric', month: 'short', year: 'numeric' })}</Link> <span className="muted small">{r.device}</span></td>
                <td className="num strong">{percent(r.judged!.error)}</td>
                <td>{basisText(r.judged!.basis)}</td>
                <td className="num">{number(r.stretches)}</td>
                <td className="num">{r.spread === null ? '–' : `±${number(Math.round(r.spread * 1000) / 10)} %`}</td>
                <td>{r.applied ? t('yes') : t('no')}</td>
                <td>
                  <button type="button" className="btn sm" aria-expanded={open === r.id} aria-controls={`pod-run-${r.id}`} onClick={() => setOpen(open === r.id ? null : r.id)}
                    title={t('The pod’s error on each straight stretch of the run, against its pace')}>
                    {open === r.id ? t('Hide') : t('By pace')}
                  </button>
                </td>
              </tr>
              {open === r.id && <tr id={`pod-run-${r.id}`} className="pod-run-row"><td colSpan={7}><PodRunChart pod={r} /></td></tr>}
              </Fragment>
            ))}</tbody>
          </table>
          </div>
          {runs.length > shown && <button type="button" className="btn sm footpod-more" onClick={() => setShown(shown + 30)}>{t('Show more')}</button>}
        </details>
      </>)}
    </div>
  );
}

/**
 * A folder whose runs hold a Stryd's metrics and whose gear lists no foot pod is offered one, over the days of those runs,
 * in use when the last run holds them (requirement "Foot pod in the gear": the Stryd added to the gear list).
 */
export function StrydSuggestion({ runs, busy, addPod }: { runs: PodRun[]; busy: boolean; addPod: (pod: Omit<Gear, 'id'>) => Promise<void> }) {
  const stryd = useMemo(() => strydDays(runs), [runs]);
  if (!stryd) return null;
  const lastRun = runs.reduce((m, r) => (r.startTime > m ? r.startTime : m), '');
  const shown = (iso: string) => dateText(iso, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <div className="banner footpod-suggest" role="status">
      <span aria-hidden="true" className="footpod-suggest-mark">⚡</span>
      <span>{t('Your runs from {from} to {to} hold metrics only a Stryd gives (form power, air power). Add it to your gear: its runs are judged against the GPS and can be corrected.', { from: shown(stryd.from), to: shown(stryd.to) })}</span>
      <button type="button" className="btn primary sm" disabled={busy} onClick={() => void addPod({ name: 'Stryd', type: 'footPod', from: dayOfTime(stryd.from), to: dayOfTime(stryd.to) === dayOfTime(lastRun) ? null : dayOfTime(stryd.to) })}>{t('Add Stryd to gear')}</button>
    </div>
  );
}
