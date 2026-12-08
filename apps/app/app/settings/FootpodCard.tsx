'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOpenFolder } from '@/lib/client';
import { judgeAll, watchSummary, type FootpodFile, type PodRun } from '@/lib/footpod';
import { PATHS, readJson } from '@/lib/fs';
import { dateText, number, t } from '@/lib/i18n';
import { readSettings, writeSettings } from '@/lib/settings';

/** What the card shows: every run of a pod, and whether the correction is on. */
export interface FootpodState { runs: PodRun[]; on: boolean }

/** The runs of a pod (derived/footpod.json) and the correction's setting, read before the Data tab is drawn (layout shift 0). */
export async function readFootpod(folder: Parameters<typeof readSettings>[0]): Promise<FootpodState> {
  const [file, settings] = await Promise.all([readJson<FootpodFile>(folder, PATHS.footpod), readSettings(folder)]);
  return { runs: file?.runs ?? [], on: settings.podCorrection === true };
}

/** An error as the runner reads it: "+6.8 %", a share to a tenth of a percent, its sign written. */
const percent = (share: number | null) => (share === null ? '–' : `${share >= 0 ? '+' : '−'}${number(Math.round(Math.abs(share) * 1000) / 10)} %`);

/**
 * The foot pod's accuracy (need "Foot pod accuracy": "okazuje sie ze stryd zawyza a z niego mam predkosc, dystans i
 * inne metryki ... algorytm ktory ocenia dokladnosc stryda w kontkesicie kazdego biegu i daje mozliwosc w settings
 * aby przeliczac wszystkie metryki"): each watch's pod judged against the GPS of its runs' straight stretches
 * (lib/footpod), each run with its error and its basis, and the switch that rebuilds every run with the pod's speed
 * and distance corrected (requirement "Foot pod correction in Settings").
 */
export function FootpodCard({ initial, busy, rebuild }: { initial: FootpodState; busy: boolean; rebuild: (podCorrection: boolean) => Promise<void> }) {
  const { folder } = useOpenFolder();
  const [runs, setRuns] = useState<PodRun[]>(initial.runs);
  const [on, setOn] = useState(initial.on);
  // Read again when a job ends (a rebuild, an import): the screen drew it whole at first, from what the tab read.
  const read = useCallback(async () => {
    const now = await readFootpod(folder);
    setRuns(now.runs);
    setOn(now.on);
  }, [folder]);
  useEffect(() => { if (!busy) read().catch(() => undefined); }, [read, busy]);
  const judged = useMemo(() => judgeAll(runs), [runs]);
  const watches = useMemo(() => watchSummary(runs, judged), [runs, judged]);
  const corrected = runs.some((r) => r.corrected);

  const toggle = async (next: boolean) => {
    setOn(next);
    await writeSettings(folder, { schemaVersion: 1, podCorrection: next });
    await rebuild(next);
  };

  return (
    <section className="card display-card footpod-card" aria-label={t('Foot pod')}>
      <div className="settings-head">
        <div>
          <h2>{t('Foot pod')}</h2>
          <p className="muted small">{t('A foot pod (a Stryd) gives the watch its pace and distance. Each run of a pod is checked against its GPS on straight stretches, where the GPS line is the distance run; a run with too few is judged by the runs of the same watch nearest in time.')}</p>
        </div>
      </div>
      {runs.length === 0 ? (
        <p className="muted small">{t('No run of a foot pod in this folder: its runs hold no metric only a Stryd gives (form power, air power).')}</p>
      ) : (<>
        <div className="table-scroll" tabIndex={0} role="region" aria-label={t('Foot pod of each watch')}>
        <table className="data footpod-watches">
          <thead><tr><th>{t('Watch')}</th><th className="num">{t('Runs')}</th><th className="num" title={t('The pod’s distance over the GPS’s, the median of the runs: + too long')}>{t('Error')}</th><th className="num">{t('By the GPS')}</th><th className="num">{t('By the model')}</th><th className="num" title={t('Runs whose watch took the speed from the GPS: nothing to correct')}>{t('Speed from GPS')}</th></tr></thead>
          <tbody>{watches.map((w) => (
            <tr key={w.device}><td className="strong">{w.device}</td><td className="num">{number(w.runs)}</td><td className="num strong">{percent(w.error)}</td><td className="num">{number(w.gps)}</td><td className="num">{number(w.model)}</td><td className="num">{number(w.gpsSpeed)}</td></tr>
          ))}</tbody>
        </table>
        </div>
        <div className="display-row">
          <label htmlFor="pod-correction">
            <div className="display-name">{t('Correct pace and distance')}</div>
            <div className="muted small">{t('Rebuilds every run of a pod with its speed divided by its error at that speed: distance, laps, pace, step length, segments, efficiency and everything read from them follow. Power, cadence, ground contact and the FIT files stay as recorded. Off: the runs as the pod recorded them.')}</div>
          </label>
          <input id="pod-correction" type="checkbox" className="switch" checked={on} disabled={busy} onChange={(e) => { toggle(e.target.checked).catch(() => undefined); }} />
        </div>
        {on && !corrected && !busy && <p className="banner warn">{t('Not applied yet: the runs are rebuilt with the correction.')}</p>}
        <details className="footpod-runs">
          <summary>{t('Each run ({n})', { n: number(runs.length) })}</summary>
          <div className="table-scroll" tabIndex={0} role="region" aria-label={t('Foot pod of each run')}>
          <table className="data">
            <thead><tr><th>{t('Run')}</th><th className="num" title={t('At the run’s mean pace')}>{t('Error')}</th><th>{t('Judged by')}</th><th className="num" title={t('Straight GPS stretches of 30 s the run’s error rests on')}>{t('Stretches')}</th><th className="num" title={t('How far the stretches lie from the run’s line, the median')}>{t('Spread')}</th></tr></thead>
            <tbody>{[...runs].reverse().map((r) => {
              const j = judged.get(r.id)!;
              return (
                <tr key={r.id}>
                  <td><Link href={`/run?id=${r.id}`}>{dateText(r.startTime, { day: 'numeric', month: 'short', year: 'numeric' })}</Link> <span className="muted small">{r.device}</span></td>
                  <td className="num strong">{percent(j.error)}</td>
                  <td>{j.basis === 'gps' ? t('the GPS') : j.basis === 'model' ? t('the model') : j.basis === 'gpsSpeed' ? t('speed from GPS, not corrected') : '–'}</td>
                  <td className="num">{number(r.stretches)}</td>
                  <td className="num">{r.spread === null ? '–' : `±${number(Math.round(r.spread * 1000) / 10)} %`}</td>
                </tr>
              );
            })}</tbody>
          </table>
          </div>
        </details>
      </>)}
    </section>
  );
}
