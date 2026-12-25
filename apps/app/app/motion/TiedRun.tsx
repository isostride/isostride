import Link from 'next/link';
import { useEffect, useState } from 'react';
import { distanceText, number, t } from '@isostride/core/i18n';
import { type Moment, momentOf, runOfVideo, runsOf, type RunMetrics, type Summary, tieToRun, whenRecorded } from '@isostride/core/motion';
import { useDataVersion } from '@/components';
import { usePlace } from './place';
import { date } from './text';
import { notKept } from './words';

type Run = Awaited<ReturnType<typeof runsOf>>[number];
const CLOSEST = 40;   // runs to choose from, those nearest in time first
const nameOf = (r: Pick<Run, 'title' | 'startTime' | 'distance'>) =>
  [date(r.startTime, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }), distanceText(r.distance, 1), ...(r.title ? [r.title] : [])].join(' · ');

/** The run the video was recorded in: found by the time, or chosen; what the watch says of that moment beside what the video says. */
export function TiedRun({ summary, run, from }: { summary: Summary; run: RunMetrics; from: number }) {
  const place = usePlace(), version = useDataVersion(), { id, recordedAt, runId, createdAt } = summary, when = whenRecorded(summary);
  /** `byTime`: the run found by the time, where the runner chose none. */
  const [{ moment, byTime }, setFound] = useState<{ moment: Moment | null; byTime: Moment | null }>({ moment: null, byTime: null }), [runs, setRuns] = useState<Run[] | null>(null);
  useEffect(() => {
    let now = true;
    const search = () => runOfVideo(place.folder, recordedAt, run.analysis_duration_s, from);
    // A run chosen by hand may have been taken out of the folder since
    const found = runId ? momentOf(place.folder, runId, recordedAt, run.analysis_duration_s, from).then(m => m ?? search()) : search();
    void found.then(m => { if (now) setFound(runId === null ? { moment: null, byTime: m } : { moment: m, byTime: null }); }, () => undefined);
    const near = when ? Date.parse(when) : createdAt, away = (r: Run) => Math.abs(Date.parse(r.startTime) - near);
    void runsOf(place.folder).then(all => { if (now) setRuns([...all].sort((a, b) => away(a) - away(b)).slice(0, CLOSEST)); }, () => undefined);
    return () => { now = false; };
  }, [place, version, runId, recordedAt, when, createdAt, run.analysis_duration_s, from]);
  if (!runs?.length) return null;
  const shown = moment && !runs.some(r => r.id === moment.runId) ? [moment, ...runs].map(r => 'runId' in r ? { ...r, id: r.runId } : r) : runs;
  const rows = moment ? [
    [t('Cadence'), run.cadence_spm, moment.cadence, t('steps/min')] as const,
    [t('Ground contact'), run.avg_ground_contact_ms, moment.contactMs, 'ms'] as const,
  ].filter(([, video, watch]) => video !== null && watch !== null) : [];
  return (
    <section className="card pad tied">
      <header className="card-head">
        <h2>{t('The run on your watch')}</h2>
        <span className="spacer" />
        <select aria-label={t('The run this video is from')} value={moment?.runId ?? ''} onChange={e => { tieToRun(place, id, e.target.value || null).catch(notKept); }}>
          <option value="">{t('No run')}</option>
          {shown.map(r => <option key={r.id} value={r.id}>{nameOf({ ...r, title: r.title ?? null })}</option>)}
        </select>
        {moment && <Link className="btn" href={`/run?id=${encodeURIComponent(moment.runId)}`}>{t('Open the run')}</Link>}
      </header>
      {rows.length > 0 ? (
        <div className="table-wrap"><table className="detail">
          <thead><tr><th>{t('Metric')}</th><th>{t('Video')}</th><th>{t('Watch')}</th><th>{t('Difference')}</th></tr></thead>
          <tbody>{rows.map(([name, video, watch, unit]) => (
            <tr key={name}><td>{name}</td><td><b>{number(video!, 0)}</b> {unit}</td><td><b>{number(watch!, 0)}</b> {unit}</td><td>{number(Math.round(video!) - Math.round(watch!), 0, { signDisplay: 'exceptZero' })} {unit}</td></tr>
          ))}</tbody>
        </table></div>
      ) : runId === null ? <p className="note">{t('You chose no run for this video.')}{byTime && <>{' '}{t('By its time it was recorded in the run of {run}.', { run: nameOf(byTime) })}{' '}
        <button type="button" className="btn sm" onClick={() => { tieToRun(place, id, undefined).catch(notKept); }}>{t('Tie it to that run')}</button></>}</p>
      : <p className="note">{!moment ? t('No run of your folder was going on when this video was recorded, or the time of it is not known. Choose the run yourself, or give the time at the top of the page.')
        : !recordedAt ? t('The time of the recording is not known, so the watch cannot be set beside the video. Give it at the top of the page.')
        : moment.at === null ? t('The time of the video is not within this run, so the watch cannot be set beside it.')
        : t('The watch measured neither the cadence nor the ground contact then.')}</p>}
      {rows.length > 0 && <p className="note">{t('The watch is averaged from 10 s before the video to 10 s after it. A large difference says that one of the two is off, not which.')}</p>}
      {moment?.at != null && <p className="note">{t('The run holds these results as metrics of the sensor “video”, at the seconds of the recording: on its chart, in its segments and in Comparisons.')}</p>}
    </section>
  );
}
