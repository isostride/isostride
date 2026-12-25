import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { msg, number, t } from '@isostride/core/i18n';
import { keptModels, MODELS, MOTION_DEFAULTS, type MotionSettings, type Phase, PHASES, sameMotionSettings } from '@isostride/core/motion';
import { notify } from '@/components';
import { size, type Text } from './text';
import { go, hrefOf, PageHead, usePlace } from './place';
import { type Draft, DropZone, keepDraft, keptDraft } from './DropZone';
import { Icon } from './icons';
import { useBlobUrl } from './Library';
import { readPref } from './prefs';
import { AnalysisForm, RunnerForm, SURE_PER_CENT, SureForm, validRunner, validSettings } from './RunnerForm';
import { keepFilled, keepSettings, keptSettings, withFilled } from './settings';
import { clearTask, discardTask, FRAME_MS, type Kept, runTask, saveAgain, stopTask, type Task, taskFailed, useBusy, useTask } from './task';
import { clock, problemText } from './words';

export function NewAnalysis() {
  const place = usePlace(), task = useTask(), busy = useBusy();
  const [draft, setDraft] = useState(keptDraft), file = draft?.file ?? null, range = draft?.range ?? null;
  // Null until read: the form is not seen before, so that nothing in it changes under the eyes or the fingers
  const [settings, setSettings] = useState<MotionSettings | null>(null), [options, setOptions] = useState(MOTION_DEFAULTS);
  useEffect(() => {
    let here = true;
    void keptSettings(place.folder).then(kept => { if (here) { setSettings(kept); setOptions(withFilled(place.folder, kept)); } });
    return () => { here = false; };
  }, [place.folder]);
  const fill = (next: MotionSettings) => { setOptions(next); if (settings) keepFilled({ folder: place.folder, from: settings, to: next }); };
  const keep = async (from: MotionSettings) => {
    try { await keepSettings(place.folder, { at: from }, options); } catch { return false; }
    keepFilled(null);
    setSettings(options);
    return true;
  };
  const running = task?.state === 'running';
  // An analysis that failed was of another video
  const change = (next: Draft | null) => { keepDraft(next); setDraft(next); };
  const choose = (next: File) => { clearTask(); change({ file: next, range: null }); };
  const done = (saved: Kept | null, name: string, video: Blob) => {
    const here = location.pathname + location.search === hrefOf('new');
    if (!saved) { if (!here && taskFailed()) notify({ text: t('The analysis of {name} did not work. See why on the Motion screen.', { name }) }); return; }
    keepFilled(null);   // it was of this video
    // Another one may have been chosen meanwhile, to be analysed next
    if (keptDraft()?.file === video) change(null);
    if (saved.elsewhere) return;
    if (here) go({ id: saved.id }); else notify({ text: t('{name} is analysed: see it on the Motion screen.', { name }) });
  };
  // The button that stopped it is gone, and the focus with it
  const submit = useRef<HTMLButtonElement>(null), ran = useRef(false);
  useEffect(() => {
    if (!task && ran.current && document.activeElement === document.body) submit.current?.focus({ preventScroll: true });
    ran.current = !!task;
  }, [task]);
  const start = async () => {
    if (!file) return;
    // The first height given is the runner's own; later another one may be of somebody else, and is kept only when asked
    if (settings && !settings.heightCm && options.heightCm) void keep(settings);
    // Asks that the browser does not clear the analyses when the disk gets full
    void navigator.storage?.persist?.();
    const whole = !range || range.to >= range.length - 0.02;
    done(await runTask(place, file.name, file, { ...options, from: range?.from ?? 0, to: whole ? null : range.to }), file.name, file);
  };

  return (
    <>
      <PageHead eyebrow={t('From a video of a run')} title={t('New analysis')} />
      <div className="new">
        <section className="card pad">
          {running ? <Preview file={task.video} name={task.name} range={null} onRange={() => {}} locked onChange={choose} />
            : file ? <Preview file={file} name={file.name} range={range} onRange={range => change({ file, range })} locked={false} onChange={choose} />
            : <DropZone onFile={choose} />}
          {running && file && file !== task.video && <p className="note" role="status">{t('{name} is next: it can be analysed once this one is done.', { name: file.name })}</p>}
        </section>
        <section className="card pad">
          {task ? <Steps task={task} onBack={clearTask} onSaved={saved => done(saved, task.name, task.video)} /> : (
            <form style={settings ? undefined : { visibility: 'hidden' }} onSubmit={e => { e.preventDefault(); void start(); }}>
              <h2>{t('The runner')}</h2>
              <RunnerForm value={options} onChange={o => fill({ ...options, ...o })} />
              <h2>{t('The analysis')}</h2>
              <AnalysisForm value={options} onChange={fill} />
              <details className="more">
                <summary>{t('The networks')}</summary>
                <SureForm value={options} onChange={fill} />
              </details>
              {!validSettings(options) && validRunner(options) && <p className="warning">{t('Certainty of the detector')}: {t('In per cent, from {least} to {most}.', SURE_PER_CENT)}</p>}
              <button ref={submit} className="btn primary wide" disabled={busy || !file || !validSettings(options)}>{t('Analyse')}</button>
              <p className="note from-settings">
                <span>{t('It starts from what is set in')} <Link href="/settings?tab=motion">{t('Settings')} › {t('Motion')}</Link>.</span>
                <button type="button" className="btn sm" disabled={!settings || !validSettings(options) || sameMotionSettings(settings, options)}
                  onClick={() => void keep(settings!).then(kept => { if (!kept) notify({ text: t('The change could not be saved. See that your data folder is where it was, and try again.') }); })}>{t('Save in Settings')}</button>
              </p>
              {busy && <Making />}
              <Estimate options={options} seconds={range ? range.to - range.from : null} />
            </form>
          )}
        </section>
      </div>
    </>
  );
}

/** Why an analysis cannot start, and the way out from wherever this is said. */
export const Making = () => (
  <p className="warning">{t('A video is being made. The analysis can start after it.')} <button type="button" className="btn sm" onClick={stopTask}>{t('Stop')}</button></p>
);

/** What still has to be fetched, and whether there is a graphics card to run on. */
function Estimate({ options, seconds }: { options: MotionSettings; seconds: number | null }) {
  const [missing, setMissing] = useState(0);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    void keptModels().then(kept => setMissing((['detector', 'pose', ...(options.depth ? ['depth'] as const : [])] as const)
      .filter(n => !kept.includes(n)).reduce((s, n) => s + MODELS[n].bytes, 0)));
    void Promise.resolve(navigator.gpu?.requestAdapter()).then(a => setSlow(!a), () => setSlow(true));
  }, [options.depth]);
  const measured = Number(readPref(FRAME_MS));
  const perFrame = measured ? measured + (options.depth ? 100 : 0) : null;   // the depth map takes about 100 ms more
  return (
    <div className="estimate">
      {!options.heightCm && <p className="warning">{t('Without the height there are no centimetres.')}</p>}
      {slow && <p className="warning">{t('This browser gives no access to the graphics card (WebGPU). The analysis runs on the processor, several times slower.')}</p>}
      {missing > 0 && <p>{t('First it fetches the networks: {size}, once.', { size: size(missing) })}</p>}
      {/* Phones record 30 or 60 frames per second, and that is not known before reading the file */}
      {seconds !== null && perFrame && !slow && <p>{t('About {time} for a video at 30 frames per second.', { time: clock(Math.ceil(seconds * 30 / options.step * perFrame / 1000)) })}</p>}
    </div>
  );
}

function Preview({ file, name, range, onRange, locked, onChange }: {
  file: Blob; name: string; range: { from: number; to: number; length: number } | null; locked: boolean;
  onRange: (r: { from: number; to: number; length: number }) => void; onChange: (f: File) => void;
}) {
  const url = useBlobUrl(file), video = useRef<HTMLVideoElement>(null), input = useRef<HTMLInputElement>(null);
  const move = (end: 'from' | 'to', value: number) => {
    if (!range) return;
    const next = end === 'from' ? { ...range, from: Math.min(value, range.to - 0.2) } : { ...range, to: Math.max(value, range.from + 0.2) };
    onRange(next);
    if (video.current) video.current.currentTime = next[end];
  };
  return (
    <div className="video-preview">
      <header>
        <h2 title={name}>{name}</h2><small>{size(file.size)}</small><span className="spacer" />
        {!locked && <button type="button" className="btn sm" onClick={() => input.current!.click()}>{t('Another video')}</button>}
        <input ref={input} type="file" accept="video/*,.mov,.mkv" hidden onChange={e => { const f = e.target.files?.[0]; if (f) onChange(f); e.target.value = ''; }} />
      </header>
      <video ref={video} src={url} controls playsInline muted
        onLoadedMetadata={e => { const length = e.currentTarget.duration; if (Number.isFinite(length) && range?.length !== length) onRange({ from: 0, to: length, length }); }} />
      {range && range.length > 1 && (
        <fieldset className="range" disabled={locked}>
          <legend>{t('Part to analyse')}<b>{clock(range.from, 1)} – {clock(range.to, 1)}</b></legend>
          <div style={{ '--from': range.from / range.length, '--to': range.to / range.length } as React.CSSProperties}>
            <input type="range" min={0} max={range.length} step={0.01} value={range.from} aria-label={t('Start')} style={{ zIndex: range.from > range.length / 2 ? 1 : undefined }} onChange={e => move('from', Number(e.target.value))} />
            <input type="range" min={0} max={range.length} step={0.01} value={range.to} aria-label={t('End')} onChange={e => move('to', Number(e.target.value))} />
          </div>
        </fieldset>
      )}
    </div>
  );
}

const STEPS: Record<Phase, Text> = {
  models: msg('Loading the networks'), pose: msg('Finding the runner in each frame'), body: msg('Metrics and score'),
  depth: msg('Depth map'), strobe: msg('Whole run in one picture'),
};

export function Steps({ task, onBack, onSaved }: { task: Task; onBack: () => void; onSaved: (saved: Kept | null) => void }) {
  const { progress, reached, options } = task;
  const phases = PHASES.filter(p => (p !== 'depth' || options.depth) && (p !== 'strobe' || options.strobe));
  if (task.state === 'failed' && task.error?.code === 'storage') return (
    <div className="failed" role="alert">
      <h2>{t('The analysis could not be saved')}</h2>
      <p className="note">{task.name}</p>
      <p>{t('Your data folder {name} did not take it. See that the folder is where it was and that the disk has room, then save it again: nothing has to be analysed anew while this tab is open.', { name: task.place.folder.name })}</p>
      <div className="actions">
        <button type="button" className="btn primary" onClick={() => void saveAgain().then(onSaved)}>{t('Save again')}</button>
        <button type="button" className="btn" onClick={() => { discardTask(); onBack(); }}>{t('Discard')}</button>
      </div>
    </div>
  );
  if (task.state === 'failed') return (
    <div className="failed" role="alert">
      <h2>{t(task.error?.code === 'no-runner' ? msg('No runner found') : msg('The analysis did not work'))}</h2>
      <p>{task.error?.code === 'no-runner' ? t('The whole runner has to be in the picture, large enough and in good light.')
        : task.error?.code === 'codec' ? t('This browser cannot read this kind of video. iPhones record in HEVC, which not every browser and computer can read. Try another browser, or save the video as H.264: on an iPhone choose Settings › Camera › Formats › Most Compatible.')
        : problemText(task.error?.message ?? '')}</p>
      <button type="button" className="btn" onClick={onBack}>{t('Back')}</button>
    </div>
  );
  const left = progress?.perFrameMs ? (progress.total - progress.done) * progress.perFrameMs / 1000 : null;
  return (
    <div className="task-steps">
      <h2>{t('Analysing')}</h2>
      <p className="note">{task.name}</p>
      <ol>
        {phases.map(p => {
          const done = phases.indexOf(p) < phases.indexOf(reached), on = p === reached;
          const share = on && progress?.phase === p && progress.total ? progress.done / progress.total : 0;
          return (
            <li key={p} className={done ? 'done' : on ? 'on' : ''} aria-current={on ? 'step' : undefined}>
              <span className="step-mark">{done ? <Icon of="check" size={14} /> : phases.indexOf(p) + 1}</span>
              <span>{t(STEPS[p])}
                {on && progress?.phase === p && progress.total > 1 && <>
                  <progress max={1} value={share} />
                  <small>{p === 'models' ? `${size(progress.done)} / ${size(progress.total)}` : `${number(progress.done, 0)} / ${number(progress.total, 0)}`}
                    {left !== null && p === 'pose' && ` · ${t('{time} left', { time: clock(left) })}`}
                    {progress.again && ` · ${t('once more where it was not the runner')}`}</small>
                </>}
              </span>
            </li>
          );
        })}
      </ol>
      {task.saving ? <p className="note" role="status">{t('Writing it into your data folder…')}</p>
        : <button type="button" className="btn wide" onClick={stopTask}>{t('Stop')}</button>}
      <p className="note">{t('You can look at other pages in the meantime. Keep this tab open.')}</p>
    </div>
  );
}
