import { useEffect, useRef, useState } from 'react';
import { msg, number, t } from '@isostride/core/i18n';
import { type AnalysisOptions, keptModels, MODELS, type Phase, PHASES } from '@isostride/core/motion';
import { notify } from '@/components';
import { size, type Text } from './text';
import { go, hrefOf, PageHead, usePlace } from './place';
import { type Draft, DropZone, keepDraft, keptDraft } from './DropZone';
import { Icon } from './icons';
import { useBlobUrl } from './Library';
import { readPref, writePref } from './prefs';
import { Choice, RunnerForm, validRunner } from './RunnerForm';
import { clearTask, discardTask, FRAME_MS, type Kept, runTask, saveAgain, stopTask, type Task, taskFailed, useBusy, useTask } from './task';
import { clock, problemText } from './words';

const LAST = 'motion.options';
type Choices = Omit<AnalysisOptions, 'from' | 'to'>;
const DEFAULTS: Choices = { heightCm: null, segments: {}, side: 'auto', view: 'auto', step: 1, depth: false, strobe: false };

function lastOptions(): Choices {
  try { return { ...DEFAULTS, ...JSON.parse(readPref(LAST) ?? '{}') as Choices }; } catch { return DEFAULTS; }
}

export function NewAnalysis() {
  const place = usePlace(), task = useTask(), busy = useBusy();
  const [draft, setDraft] = useState(keptDraft), file = draft?.file ?? null, range = draft?.range ?? null;
  const [options, setOptions] = useState(lastOptions);
  const running = task?.state === 'running';
  // An analysis that failed was of another video
  const change = (next: Draft | null) => { keepDraft(next); setDraft(next); };
  const choose = (next: File) => { clearTask(); change({ file: next, range: null }); };
  const done = (saved: Kept | null, name: string, video: Blob) => {
    const here = location.pathname + location.search === hrefOf('new');
    if (!saved) { if (!here && taskFailed()) notify({ text: t('The analysis of {name} did not work. See why on the Motion screen.', { name }) }); return; }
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
    writePref(LAST, JSON.stringify(options));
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
            <form onSubmit={e => { e.preventDefault(); void start(); }}>
              <h2>{t('The runner')}</h2>
              <RunnerForm value={options} onChange={o => setOptions({ ...options, ...o })} />
              <h2>{t('The analysis')}</h2>
              <div className="field">
                <span>{t('Frames')}</span>
                <Choice label={t('Frames')} value={options.step} onChange={step => setOptions({ ...options, step })}
                  options={[[1, t('Every')], [2, t('Every 2nd')], [3, t('Every 3rd')]]} />
              </div>
              <Check checked={options.strobe} onChange={strobe => setOptions({ ...options, strobe })}
                text={t('Whole run in one picture')} note={t('For a camera that stands still')} />
              <Check checked={options.depth} onChange={depth => setOptions({ ...options, depth })}
                text={t('Depth map')} note={t('How far everything is, as a second video')} />
              <button ref={submit} className="btn primary wide" disabled={busy || !file || !validRunner(options)}>{t('Analyse')}</button>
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

export function Check({ checked, onChange, text, note }: { checked: boolean; onChange: (v: boolean) => void; text: string; note: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span>{text}<small>{note}</small></span>
    </label>
  );
}

/** What still has to be fetched, and whether there is a graphics card to run on. */
function Estimate({ options, seconds }: { options: Choices; seconds: number | null }) {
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
      {!options.heightCm && <p className="warning">{t('Without the height there is no 3D skeleton and no centimetres.')}</p>}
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
  models: msg('Loading the networks'), pose: msg('Finding the runner in each frame'), body: msg('3D skeleton and metrics'),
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
