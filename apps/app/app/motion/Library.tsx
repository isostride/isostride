import { useEffect, useState } from 'react';
import { msg, number, t } from '@isostride/core/i18n';
import { date, size } from './text';
import { forgetModels, getFile, keptModels, type ModelName, MODELS, type Summary, whenRecorded } from '@isostride/core/motion';
import { PageHead, To, usePlace } from './place';
import { DropZone } from './DropZone';
import { Icon } from './icons';
import { useTask } from './task';
import { doubtful, viewName } from './words';

/** The address of a blob, for as long as it is shown. */
/**
 * An address the page can show a file at. The browser makes it (blob:, the page and a number), so that nothing of the file's
 * own is in it: encoded, it stays as it is, and the static analysis can tell too.
 */
export const addressOf = (blob: Blob) => encodeURI(URL.createObjectURL(blob));

export function useBlobUrl(blob: Blob | null | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const made = addressOf(blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [blob]);
  return url;
}

export function Library({ analyses }: { analyses: Summary[] | null }) {
  if (!analyses) return null;
  if (!analyses.length) return <Welcome />;
  return (
    <>
      <PageHead eyebrow={t('Your running technique, from video')} title={t('Motion')}>
        {analyses.filter(a => !a.damaged).length > 1 && <To className="btn" to={{ compare: [null, null] }}><Icon of="compare" size={15} />{t('Compare two')}</To>}
        <To className="btn primary" to="new"><Icon of="add" size={15} />{t('New analysis')}</To>
      </PageHead>
      <Running />
      <div className="library">{analyses.map(a => <Entry key={a.id} a={a} />)}</div>
      <Networks />
    </>
  );
}

/** The analysis being made, or that failed, while the screen it was begun on is not looked at. */
function Running() {
  const task = useTask();
  // One measured again says it on its own page
  if (!task || task.id) return null;
  return (
    <p className="card running" role="status"><span>{task.state === 'running' ? t('Analysing {name}…', { name: task.name }) : t('The analysis of {name} did not work.', { name: task.name })}</span>
      <To className="btn sm" to="new">{t(task.state === 'running' ? msg('See how far it is') : msg('See why'))}</To></p>
  );
}

/** Not an empty list: the analyses may still be there. */
export function StorageProblem() {
  return (
    <div className="motion-start"><div className="card pad gone" role="alert">
      <h2>{t('Your analyses cannot be read')}</h2>
      <p>{t('They are in your data folder, which the browser cannot read now. That does not mean they are gone: see that the disk is connected and the folder is where it was.')}</p>
      <button type="button" className="btn" onClick={() => location.reload()}>{t('Try again')}</button>
    </div></div>
  );
}

function Entry({ a }: { a: Summary }) {
  const picture = useBlobUrl(useThumbnail(a)), recorded = whenRecorded(a);
  return (
    <To className="card entry" to={{ id: a.id }}>
      <img src={picture} alt="" />
      <div>
        <p className="eyebrow">{recorded ? date(recorded) : t('analysed {date}', { date: date(a.createdAt) })} · {viewName(a.view)}{a.slowMotion && <> · <span style={{ whiteSpace: 'nowrap' }}>{t('slow motion')}</span></>}</p>
        <h2>{a.name}</h2>
        {a.damaged ? <p className="figure">⚠<small>{t('damaged')}</small></p>
          : a.cadence === null && !a.slowMotion ? <p className="figure">–<small>{t('no steps found')}</small></p>
          : doubtful(a) ? <p className="figure" title={t('These results cannot be right')}>⚠<small>{t('not reliable')}</small></p>
          : a.score === null ? <p className="figure">–<small>{t('no score')}</small></p>
          : <p className="figure">{number(a.score, 0)}<small>/ 100 · {a.view === 'side' && !a.slowMotion ? a.grade : t('partial')}</small></p>}
        <dl>
          <div><dd>{a.cadence === null ? '–' : number(a.cadence, 0)}</dd><dt>{t('steps/min')}</dt></div>
          <div><dd>{a.contactMs === null ? '–' : `${number(a.contactMs, 0)} ms`}</dd><dt>{t('contact')}</dt></div>
          <div><dd>{number(a.seconds, 1)} s</dd><dt>{t('analysed')}</dt></div>
        </dl>
      </div>
    </To>
  );
}

function useThumbnail({ id, score }: Summary): Blob | undefined {
  const place = usePlace(), [picture, setPicture] = useState<Blob>();
  // Made anew with the score
  useEffect(() => { void getFile(place, id, 'thumbnail').then(setPicture, () => undefined); }, [place, id, score]);
  return picture;
}

/** The networks take more room in the browser than all else of the app: said, and removed at will. */
function Networks() {
  const [kept, setKept] = useState<ModelName[]>([]);
  useEffect(() => { void keptModels().then(setKept); }, []);
  if (!kept.length) return null;
  return (
    <p className="note networks">{t('The networks that find the runner take {size} in this browser.', { size: size(kept.reduce((sum, n) => sum + MODELS[n].bytes, 0)) })}
      <button type="button" className="btn sm" onClick={() => void forgetModels().then(() => setKept([]))}>{t('Remove the networks')}</button></p>
  );
}

function Welcome() {
  return (
    <div className="motion-start">
      <Running />
      <div className="card motion-start-card">
        <aside>
          <h1>{t('Motion')}</h1>
          <p>{t('See your running technique: joint angles, ground contact, cadence and what to work on, from an ordinary phone video.')}</p>
          <ul>
            <li>{t('Skeleton and joint angles in every frame')}</li>
            <li>{t('Metrics and score of the technique, with advice')}</li>
            <li>{t('Charts in step with the video')}</li>
          </ul>
          <p className="note">🔒 {t('Your video never leaves this computer.')}</p>
        </aside>
        <section>
          <h2>{t('Choose a video of a run')}</h2>
          <p>{t('Best from the side, with the whole runner in the picture, the camera still, at 60 frames per second or more.')}</p>
          <DropZone />
          <p className="note">{t('The first analysis fetches the networks that find the runner ({size}). They stay in this browser.', { size: '471 MB' })}</p>
        </section>
      </div>
    </div>
  );
}
