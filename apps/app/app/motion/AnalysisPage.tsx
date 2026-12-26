import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type Analysis, type AnalysisOptions, attachVideo, deleteAnalysis, type FileKind, findSummary, getAnalysis, getFile, goesOver, hiddenBySlowMotion, onChange, parseMotionSettings, renameAnalysis, type RunnerOptions, type Summary } from '@isostride/core/motion';
import { msg, number, t } from '@isostride/core/i18n';
import { notify } from '@/components';
import { date, size, type Text } from './text';
import { go, To, usePlace } from './place';
import { Charts } from './Charts';
import { DropZone } from './DropZone';
import { Icon } from './icons';
import { KeysAlone } from './keys';
import { Menu } from './Menu';
import { addressOf, StorageProblem, useBlobUrl } from './Library';
import { Metrics, Tiles } from './Metrics';
import { Making, Steps } from './NewAnalysis';
import { keptSettings } from './settings';
import { Player } from './Player';
import { RecordedDialog } from './RecordedDialog';
import { Check, RunnerForm, validRunner } from './RunnerForm';
import { clearTask, runRendering, runTask, stopTask, useBusy, useRendering, useTask } from './task';
import { Score, Technique } from './Technique';
import { TiedRun } from './TiedRun';
import { createPlayhead, startOf } from './timeline';
import { captions, clock, impossible, notARun, notKept, problemText, slowMotion, viewName } from './words';

interface Loaded { summary: Summary; analysis: Analysis; video?: File; depth?: File; strobe?: File }

export function AnalysisPage({ id }: { id: string }) {
  const place = usePlace();
  const [run, setRun] = useState<Loaded | null | 'gone' | 'unreadable' | { damaged: Summary }>(null);
  const load = useCallback(async () => {
    const summary = await findSummary(place, id);
    if (!summary) return setRun('gone');
    if (summary.damaged) return setRun({ damaged: summary });
    // One file cut off or removed by hand leaves the rest of the analysis shown
    const unlessLost = <T,>(read: Promise<T>) => read.catch((error: unknown) => { console.error(error); return undefined; });
    const file = (kind: FileKind) => unlessLost(getFile(place, id, kind));
    const [analysis, video, depth, strobe] = await Promise.all([unlessLost(getAnalysis(place, id)), file('video'), file('depth'), file('strobe')]);
    if (!analysis) return setRun({ damaged: summary });
    // The same file read again would be another blob, and the player would start anew; one written anew is no longer read by its old blob
    const same = (kept: File | undefined, read: File | undefined) => kept?.size === read?.size && kept?.lastModified === read?.lastModified ? kept : read;
    setRun(b => b && typeof b === 'object' && 'analysis' in b ? { summary, analysis, video: same(b.video, video), depth: same(b.depth, depth), strobe: same(b.strobe, strobe) }
      : { summary, analysis, video, depth, strobe });
  }, [id, place]);
  useEffect(() => { void load().catch(() => setRun('unreadable')); return onChange(() => void load().catch(() => {})); }, [load]);

  if (!run) return null;
  if (run === 'gone') return (
    <div className="motion-start"><div className="card pad gone">
      <h2>{t('This analysis is not in your folder')}</h2>
      <p>{t('It was deleted, or made in another folder.')}</p>
      <To className="btn" to="list">{t('All analyses')}</To>
    </div></div>
  );
  if (run === 'unreadable') return <StorageProblem />;
  if ('damaged' in run) return <Damaged summary={run.damaged} />;
  return <Shown run={run} />;
}

function Damaged({ summary }: { summary: Summary }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="motion-start"><div className="card pad gone" role="alert">
      <h2>{t('This analysis is damaged')}</h2>
      <p>{t('The results of {name} cannot be read from your folder. Delete the analysis and analyse the video again.', { name: summary.name })}</p>
      <div className="actions">
        <To className="btn" to="list">{t('All analyses')}</To>
        <button type="button" className="btn" onClick={() => setOpen(true)}><Icon of="trash" size={15} />{t('Delete')}</button>
      </div>
      {open && <DeleteDialog summary={summary} onClose={() => setOpen(false)} />}
    </div></div>
  );
}

function DeleteDialog({ summary, onClose }: { summary: Summary; onClose: () => void }) {
  const place = usePlace(), rendering = useRendering(), copied = useTask()?.saving?.id === summary.id;
  const remove = async () => {
    // Its video would go on being made, and be downloaded in the end
    if (rendering?.id === summary.id && !rendering.problem) stopTask();
    try { await deleteAnalysis(place, summary.id); } catch { return notify({ text: t('The analysis could not be deleted. See that your data folder is where it was, and try again.') }); }
    go('list');
  };
  return (
    <Dialog title={t('Delete this analysis?')} onClose={onClose}>
      <p>{t('{name} and the copy of its video ({size}) will be removed from your data folder. The file you chose stays where it is.', { name: summary.name, size: size(summary.bytes) })}</p>
      {copied && <p className="note">{t('The video is being copied into your folder. It can be deleted after that.')}</p>}
      <div className="dialog-foot">
        <button type="button" className="btn" onClick={onClose}>{t('Keep')}</button>
        <button type="button" className="btn danger" disabled={copied} onClick={() => void remove()}>{t('Delete')}</button>
      </div>
    </Dialog>
  );
}

function Shown({ run }: { run: Loaded }) {
  const { summary, analysis } = run, { report } = analysis;
  const [playhead] = useState(() => createPlayhead(startOf(report.charts)));
  const [range, setRange] = useState<[number, number] | null>(null);
  const video = useBlobUrl(run.video), depth = useBlobUrl(run.depth), strobe = useBlobUrl(run.strobe);
  const [recording, setRecording] = useState(false);
  const other = useMemo(() => goesOver(analysis.poses), [analysis.poses]), slow = slowMotion(report.run);
  const { width, height, fps, codec } = analysis.video;
  const facts = [
    viewName(report.run.camera_view), `${number(report.run.analysis_duration_s, 1)} s`,
    `${width}×${height} · ${number(fps, 0)} fps${codec ? ` · ${codec.toUpperCase()}` : ''}`,
    ...(summary.heightCm ? [`${number(summary.heightCm, 0)} cm`] : []),
    t('analysed {date}', { date: date(summary.createdAt) }),
  ];
  return (
    <>
      <header className="run-head">
        <p className="eyebrow"><To to="list">← {t('Motion')}</To> · <Recorded summary={summary} onChange={() => setRecording(true)} /></p>
        <div className="run-title">
          <Name summary={summary} />
          <Actions run={run} />
        </div>
        <ul className="facts">{facts.map(f => <li key={f}>{f}</li>)}</ul>
      </header>
      {recording && <RecordedDialog summary={summary} onClose={() => setRecording(false)} />}
      {notARun(report.run) && (
        <div className="card pad doubt" role="note">
          <h2>⚠ {t('These results cannot be right')}</h2>
          <p>{t('The values marked ⚠ are not possible in a run, so the body was not followed well and the score means nothing. This happens when the runner is partly hidden or out of the picture, or when someone else crosses it. If the analysis is an old one, measure it again under “Runner and camera”; otherwise analyse a part in which the whole runner is seen.')}</p>
          {impossible.cadence(report.run.cadence_spm) && report.run.cadence_spm! < 120 && <p>{t('So few steps per minute are also what a video in slow motion gives. Choose one that plays at the speed of the run.')}</p>}
          {impossible.lean(report.run.avg_trunk_lean) && <p>{t('Such a lean is also what a video that lies on its side gives. Turn it upright and analyse it again.')}</p>}
        </div>
      )}
      {other !== null && <p className="warning">{t('From {time} on the skeleton is on another person or in another shot, so the results are of both. Analyse a part in which one runner is seen all the time.', { time: clock(other, 1) })}</p>}
      {slow && <p className={hiddenBySlowMotion(report.run) ? 'warning' : 'note'}>{slow}</p>}
      {analysis.options.depth && !run.depth && <p className="warning">{t('The depth map could not be made. Try again under “Runner and camera”.')}</p>}
      {analysis.options.strobe && !run.strobe && <p className="warning">{t('The picture of the whole run could not be made: it needs at least two landings.')}</p>}
      <div className="run-top">
        <section className="card pad">
          {video ? <Player data={report.charts} video={video} depth={depth} strobe={strobe} playhead={playhead} range={range} />
            : !run.video && <><KeysAlone data={report.charts} playhead={playhead} /><Missing run={run} /></>}
        </section>
        <Score evaluation={report.evaluation} run={report.run} />
      </div>
      <Tiles run={report.run} />
      <TiedRun summary={summary} run={report.run} from={analysis.options.from} />
      <Charts data={report.charts} view={report.run.camera_view} playhead={playhead} range={range} onRange={setRange} />
      <Technique evaluation={report.evaluation} own={!!Object.keys(analysis.options.score ?? {}).length} />
      <Metrics report={report} />
    </>
  );
}

/** The analysis stands without its video, but only that video fits its skeleton. */
function Missing({ run: { summary, analysis } }: { run: Loaded }) {
  const place = usePlace(), copied = useTask()?.saving?.id === summary.id, [problem, setProblem] = useState<string | null>(null), [copying, setCopying] = useState(false);
  const give = async (file: File) => {
    setProblem(null);
    if (!await isVideoOf(analysis, file)) return setProblem(t('This is another video: its length or size does not match the analysis.'));
    setCopying(true);
    await attachVideo(place, summary.id, file).catch(() => setProblem(t('The video could not be written into your folder. See that the disk has room and try again.')));
    setCopying(false);
  };
  if (copied || copying) return <div className="missing"><p role="status">{t('The video is being copied into your folder…')}</p></div>;
  return (
    <div className="missing">
      <p>{t('The video is not in your folder. Choose the file {name} to see it here again.', { name: analysis.fileName })}</p>
      <DropZone onFile={file => void give(file)} />
      {problem && <p className="warning" role="alert">{problem}</p>}
    </div>
  );
}

/** By its length and shape; where the browser cannot play it, by its name. */
function isVideoOf({ video, fileName }: Analysis, file: File): Promise<boolean> {
  const at = document.createElement('video'), url = addressOf(file);
  return new Promise<boolean>(resolve => {
    at.preload = 'metadata';
    at.onloadedmetadata = () => resolve(at.videoWidth > 0 && Math.abs(at.duration - video.seconds) < 1
      && Math.abs(at.videoWidth / at.videoHeight / (video.width / video.height) - 1) < 0.02);
    at.onerror = () => resolve(file.name === fileName);
    at.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

/** When it was recorded, with the way to change it: a file sent by a messenger has often lost it. */
function Recorded({ summary: { recordedAt, recordedDay }, onChange }: { summary: Summary; onChange: () => void }) {
  return (
    <>
      {recordedAt ? t('Recorded {date}', { date: date(recordedAt, { dateStyle: 'medium', timeStyle: 'short' }) })
        : recordedDay ? t('Recorded {date}', { date: date(`${recordedDay}T12:00:00`, { dateStyle: 'medium' }) }) : t('Day of the recording not known')}
      <button type="button" className="rename" aria-label={t('Change the day of the recording')} title={t('Change the day of the recording')} onClick={onChange}><Icon of="edit" size={13} /></button>
    </>
  );
}

function Name({ summary }: { summary: Summary }) {
  const place = usePlace();
  // The name as the field was opened with it: another tab may give another meanwhile, which a field left as it was does not take back
  const [editing, setEditing] = useState<string | null>(null), byKey = useRef(false);
  if (editing === null) return <h1 title={t('Rename')} onDoubleClick={() => setEditing(summary.name)}>{summary.name}
    <button ref={b => { if (b && byKey.current) b.focus(); byKey.current = false; }} type="button" className="rename" aria-label={t('Rename')} title={t('Rename')} onClick={() => setEditing(summary.name)}><Icon of="edit" size={15} /></button></h1>;
  const keep = (name: string) => {
    setEditing(null);
    if (name.trim() && name.trim() !== editing) renameAnalysis(place, summary.id, name.trim()).catch(notKept);
  };
  return <input className="name" defaultValue={editing} autoFocus aria-label={t('Name')} onFocus={e => e.target.select()} onBlur={e => keep(e.target.value)}
    onKeyDown={e => { if (e.key !== 'Enter' && e.key !== 'Escape') return; e.preventDefault(); /* or it presses the button that gets the focus */ byKey.current = true; if (e.key === 'Enter') e.currentTarget.blur(); else setEditing(null); }} />;
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function Actions({ run }: { run: Loaded }) {
  const { summary, analysis, video, strobe, depth } = run, { report } = analysis;
  const task = useTask(), busy = useBusy(), rendering = useRendering(), mine = rendering?.id === summary.id ? rendering : null;
  const [open, setOpen] = useState<'runner' | 'delete' | null>(null);
  const file = summary.name.replace(/[\\/:*?"<>|]+/g, '-');

  const items: [Text, string, () => void, boolean?][] = [
    [msg('Video with the skeleton'), 'MP4', async () => {
      const made = await runRendering(summary.id, video!, report.charts, captions(report));
      if (made) save(made, `${file}.mp4`);
    }, !video || busy],
    [msg('Metrics of the run'), 'CSV', () => save(new Blob([report.tables.run], { type: 'text/csv' }), `${file}-run.csv`)],
    [msg('Metrics of each frame'), 'CSV', () => save(new Blob([report.tables.frames], { type: 'text/csv' }), `${file}-frames.csv`)],
    [msg('Data of the charts'), 'JSON', () => save(new Blob([JSON.stringify(report.charts)], { type: 'application/json' }), `${file}-charts.json`)],
    ...(strobe ? [[msg('Whole run in one picture'), 'PNG', () => save(strobe, `${file}-run.png`)] as [Text, string, () => void]] : []),
    ...(depth ? [[msg('Depth map'), 'MP4', () => save(depth, `${file}-depth.mp4`)] as [Text, string, () => void]] : []),
  ];
  return (
    <div className="actions">
      <button type="button" className="btn" onClick={() => { if (task?.id !== summary.id) clearTask(); setOpen('runner'); }}><Icon of="runner" size={15} />{t('Runner and camera')}</button>
      <Menu className="btn" title={<><Icon of="download" size={15} />{t('Export')}</>}>
        {items.map(([text, kind, action, off]) => <button key={text} type="button" disabled={off} onClick={action}>{t(text)}<small>{kind}</small></button>)}
      </Menu>
      <button type="button" className="btn" onClick={() => setOpen('delete')}><Icon of="trash" size={15} />{t('Delete')}</button>
      {mine && !mine.problem && <p className="making" role="status">{t('Making the video: {share} %', { share: number(mine.share * 100, 0) })}
        <button type="button" className="btn sm" onClick={stopTask}>{t('Stop')}</button></p>}
      {mine?.problem && <p className="warning" role="alert">{problemText(mine.problem)}</p>}
      {/* Its dialog may have been closed meanwhile */}
      {task?.id === summary.id && open !== 'runner' && (task.state === 'running' ? <p className="making" role="status">{t('Measuring again…')}</p>
        : <p className="warning" role="alert">{t('It could not be measured again: these are the results from before.')} <button type="button" className="btn sm" onClick={() => setOpen('runner')}>{t('See why')}</button></p>)}
      {open === 'runner' && <RunnerDialog run={run} onClose={() => setOpen(null)} />}
      {open === 'delete' && <DeleteDialog summary={summary} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** The poses are kept, so that all of the rest can be measured anew in a moment. */
function RunnerDialog({ run: { summary, analysis, video, depth }, onClose }: { run: Loaded; onClose: () => void }) {
  const place = usePlace(), task = useTask(), busy = useBusy();
  // Read as settings are, which leaves out what an older version kept
  const [options, setOptions] = useState<AnalysisOptions>(() => ({ ...parseMotionSettings(analysis.options), from: analysis.options.from, to: analysis.options.to }));
  const change = (o: RunnerOptions) => setOptions({ ...options, ...o });
  const start = async () => {
    // Scored as all are scored now
    const { score } = await keptSettings(place.folder);
    const again = { id: summary.id, poses: analysis.poses, hasDepth: !!depth };
    if (video && await runTask(place, summary.name, video, { ...options, score }, again)) onClose();
  };
  return (
    <Dialog title={t('Runner and camera')} onClose={onClose}>
      {task ? <Steps task={task} onBack={clearTask} onSaved={saved => { if (saved) onClose(); }} /> : (
        <form onSubmit={e => { e.preventDefault(); void start(); }}>
          <RunnerForm value={options} onChange={change} />
          <Check checked={options.strobe} onChange={strobe => setOptions({ ...options, strobe })} text={t('Whole run in one picture')} note={t('For a camera that stands still')} />
          <Check checked={options.depth} onChange={depth => setOptions({ ...options, depth })} text={t('Depth map')} note={t('How far everything is, as a second video')} />
          {busy && <Making />}
          {!video && <p className="warning">{t('First add the video again.')}</p>}
          <div className="dialog-foot">
            <button type="button" className="btn" onClick={onClose}>{t('Cancel')}</button>
            <button className="btn primary" disabled={busy || !video || !validRunner(options)}>{t('Measure again')}</button>
          </div>
          <p className="note">{t('The skeleton stays as it was found, so this takes only a moment.')}</p>
        </form>
      )}
    </Dialog>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null), outside = useRef(false);
  useEffect(() => {
    const from = document.activeElement;
    if (!dialog.current!.open) dialog.current!.showModal();
    // Taken off the page and not closed, it would leave the focus nowhere
    return () => { if (from instanceof HTMLElement) from.focus(); };
  }, []);
  return (
    <dialog ref={dialog} role="dialog" aria-label={title} onClose={onClose}
      // Not when a press that began inside, as to mark the text of a field, ends out there
      onPointerDown={e => { outside.current = e.target === e.currentTarget; }} onClick={e => { if (outside.current && e.target === e.currentTarget) onClose(); }}>
      <div className="dialog-body">
        <header><h2>{title}</h2><button type="button" className="round" aria-label={t('Close')} onClick={onClose}><Icon of="close" size={16} /></button></header>
        {children}
      </div>
    </dialog>
  );
}
