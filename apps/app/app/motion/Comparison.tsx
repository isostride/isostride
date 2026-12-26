import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { type ChartsData, hiddenBySlowMotion, type Layers, type RunMetrics, scoreOf, type Summary, type TechniqueEvaluation, whenRecorded } from '@isostride/core/motion';
import { msg, number, t } from '@isostride/core/i18n';
import { inStep, type InStep, pairOf } from './compare';
import { Icon } from './icons';
import { useKeys } from './keys';
import { LayersMenu, useLayers } from './layers';
import { useBlobUrl } from './Library';
import { type Found, isLoaded, type Loaded, useLoaded } from './loaded';
import { doubtful, GROUPS, type Row, Value } from './Metrics';
import { PageHead, To, turnTo } from './place';
import { Round, Scrubber, Time, Tool } from './Player';
import { Choice } from './RunnerForm';
import { paint } from './stage';
import { date } from './text';
import { createPlayhead, followRunner, type Playhead, rowAt } from './timeline';
import { noSteps, notARun, plain, said } from './words';

/** Two analyses side by side: their videos in step, and what differs. */
export function Comparison({ analyses, a, b }: { analyses: Summary[] | null; a: string | null; b: string | null }) {
  const pair = useMemo(() => analyses && pairOf(analyses, a, b), [analyses, a, b]);
  const [mirrored, setMirrored] = useState(false);
  const one = useLoaded(pair?.[0] ?? null), two = useLoaded(pair?.[1] ?? null);
  if (!analyses) return null;
  if (!pair) return (
    <div className="motion-start"><div className="card pad gone">
      <h2>{t('Two analyses are needed')}</h2>
      <p>{t('Analyse another video of a run, and the two can be seen side by side here.')}</p>
      <div className="actions"><To className="btn primary" to="new"><Icon of="add" size={15} />{t('New analysis')}</To><To className="btn" to="list">{t('All analyses')}</To></div>
    </div></div>
  );
  // Two changed over still run to other sides; of another two nothing is known
  const pick = (to: [string, string]) => { setMirrored(false); turnTo({ compare: to }); };
  return (
    <>
      <PageHead eyebrow={<To to="list">← {t('Motion')}</To>} title={t('Two videos side by side')}>
        <button type="button" className="btn" onClick={() => turnTo({ compare: [pair[1], pair[0]] })}><Icon of="swap" size={15} />{t('Swap')}</button>
      </PageHead>
      <div className="picks">
        <Pick letter="A" id={pair[0]} other={pair[1]} analyses={analyses} onPick={id => pick([id, pair[1]])} />
        <Pick letter="B" id={pair[1]} other={pair[0]} analyses={analyses} onPick={id => pick([pair[0], id])} />
      </div>
      <Unread letter="A" found={one} />
      <Unread letter="B" found={two} />
      {isLoaded(one) && isLoaded(two) && (
        <>
          {/* Other rows, as after another choice or a new measurement: the videos start anew */}
          <Together key={[one, two].map(l => `${l.summary.id} ${l.summary.measuredAt} ${l.analysis.report.charts.rows.length}`).join(' ')} one={one} two={two} mirrored={mirrored} onMirror={setMirrored} />
          <Differences one={one} two={two} />
        </>
      )}
    </>
  );
}

function Pick({ letter, id, other, analyses, onPick }: { letter: string; id: string; other: string; analyses: Summary[]; onPick: (id: string) => void }) {
  const nameOf = (s: Summary) => `${s.name} · ${date(whenRecorded(s) ?? s.createdAt)}`;
  return (
    <div className="pick">
      <b className="letter" aria-hidden="true">{letter}</b>
      <select value={id} aria-label={t('Video {letter}', { letter })} onChange={e => onPick(e.target.value)}>
        {!analyses.some(s => s.id === id) && <option value={id}>–</option>}
        {analyses.filter(s => !s.damaged || s.id === id).map(s => <option key={s.id} value={s.id} disabled={s.id === other}>{nameOf(s)}</option>)}
      </select>
      <To className="btn" to={{ id }} aria-label={t('Open the analysis {letter}', { letter })}>{t('Open')}</To>
    </div>
  );
}

function Unread({ letter, found }: { letter: string; found: Found | null }) {
  if (!found || isLoaded(found)) return null;
  return <p className="warning" role="alert">{letter}: {found === 'gone' ? t('This analysis is not in your folder') : found === 'unreadable' ? t('Your analyses cannot be read') : t('This analysis is damaged')}. {t('Choose another one.')}</p>;
}

// ── The two videos ───────────────────────────────────────────────────────────

/** A browser plays no slower than this: then the frames are gone to one by one. */
const SLOWEST = 0.0625, FASTEST = 16;
const rowOf = (data: ChartsData, time: number) => Math.max(0, rowAt(data.rows, time));
type VideoRef = RefObject<HTMLVideoElement | null>;
/** Null where there is no video, or none the browser can play: the skeleton goes on without it. */
const playable = (video: VideoRef) => video.current && video.current.readyState > 0 && !video.current.error ? video.current : null;

/** One clock for both videos, in seconds of the first. Each is kept to it by its speed, and by a jump only where it is far off. */
function useTogether(a: ChartsData, b: ChartsData, steps: InStep) {
  const [heads] = useState(() => [createPlayhead(rowOf(a, steps.start)), createPlayhead(rowOf(b, steps.at(steps.start).time))] as const);
  const first = useRef<HTMLVideoElement>(null), second = useRef<HTMLVideoElement>(null), clock = useRef(steps.start);
  const [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1), pace = useRef(speed);
  useEffect(() => { pace.current = speed; }, [speed]);

  /** Both at a moment, standing still. */
  const show = useCallback((time: number) => {
    clock.current = Math.min(Math.max(time, steps.from), steps.to);
    const each = [[a, first, clock.current], [b, second, steps.at(clock.current).time]] as const;
    each.forEach(([data, video, at], i) => {
      const row = rowOf(data, at);
      heads[i].set(row);
      // A little after the start of the frame, or rounding would show the one before
      if (video.current) video.current.currentTime = data.rows[row].t + 0.002;
    });
  }, [a, b, steps, heads]);

  useEffect(() => {
    if (!playing) return;
    const drive = (data: ChartsData, head: Playhead, video: HTMLVideoElement | null, time: number, rate: number) => {
      if (!video) return head.set(rowOf(data, time));
      if (rate < SLOWEST) {
        if (!video.paused) video.pause();
        if (video.seeking) return;
        const row = rowOf(data, time);
        if (row !== head.row) { head.set(row); video.currentTime = data.rows[row].t + 0.002; }
        return;
      }
      if (video.paused && !video.ended) void video.play().catch(() => {});
      if (video.seeking) return;
      const behind = time - video.currentTime;
      if (Math.abs(behind) > Math.max(0.12, 0.25 * rate)) { video.currentTime = time; return; }
      const wanted = Math.min(FASTEST, Math.max(SLOWEST, rate * (1 + Math.min(0.3, Math.max(-0.3, 2 * behind / rate)))));
      if (Math.abs(video.playbackRate / wanted - 1) > 0.02) video.playbackRate = wanted;
    };
    let last = performance.now(), request = 0;
    const tick = (now: number) => {
      // A tab that was hidden goes on from where it was
      let time = clock.current + Math.min(0.1, Math.max(0, now - last) / 1000) * pace.current;
      last = now;
      if (time >= steps.to) time = steps.from;   // over and over
      clock.current = time;
      const other = steps.at(time);
      drive(a, heads[0], playable(first), time, pace.current);
      drive(b, heads[1], playable(second), other.time, other.rate * pace.current);
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(request);
      for (const video of [first.current, second.current]) video?.pause();
      show(clock.current);
    };
  }, [playing, a, b, steps, heads, show]);

  const goTo = useCallback((time: number) => { setPlaying(false); show(time); }, [show]);
  return { heads, first, second, playing, speed, setSpeed, goTo, toggle: useCallback(() => setPlaying(p => !p), []) };
}

function Together({ one, two, mirrored, onMirror }: { one: Loaded; two: Loaded; mirrored: boolean; onMirror: (on: boolean) => void }) {
  const a = one.analysis.report.charts, b = two.analysis.report.charts, steps = useMemo(() => inStep(a, b), [a, b]);
  const { heads, first, second, playing, speed, setSpeed, goTo, toggle } = useTogether(a, b, steps);
  const [layers, setLayers] = useLayers();
  const step = useCallback((by: number) => goTo(a.rows[Math.min(Math.max(heads[0].row + by, 0), a.rows.length - 1)].t), [a, heads, goTo]);
  const land = useCallback((direction: 1 | -1) => {
    const now = a.rows[heads[0].row].t, to = direction > 0 ? steps.landings.find(l => l > now) : steps.landings.findLast(l => l < now);
    if (to !== undefined) goTo(to);
  }, [a, heads, steps, goTo]);
  useKeys({ step, land, toggle });
  const range = useMemo((): [number, number] => [rowOf(a, steps.from), rowOf(a, steps.to)], [a, steps]);
  return (
    <section className="card pad player">
      <div className="toolbar"><LayersMenu layers={layers} onChange={setLayers} />
        <Tool icon="mirror" text={t('Mirror B')} title={t('Turns video B left to right, for two runs in opposite directions')} on={mirrored} onClick={() => onMirror(!mirrored)} /></div>
      <div className="sides">
        <Side letter="A" of={one} video={first} playhead={heads[0]} playing={playing} layers={layers} onClick={toggle} />
        <Side letter="B" of={two} video={second} playhead={heads[1]} playing={playing} layers={layers} mirrored={mirrored} onClick={toggle} />
      </div>
      <Scrubber data={a} playhead={heads[0]} range={range} onSeek={row => goTo(a.rows[row].t)} />
      <div className="controls">
        <Round icon="previousLanding" text={t('Previous landing')} onClick={() => land(-1)} />
        <Round icon="back" text={t('Previous frame')} onClick={() => step(-1)} />
        <Round icon={playing ? 'pause' : 'play'} text={t(playing ? msg('Pause') : msg('Play'))} main onClick={toggle} />
        <Round icon="forward" text={t('Next frame')} onClick={() => step(1)} />
        <Round icon="nextLanding" text={t('Next landing')} onClick={() => land(1)} />
        <span className="spacer" />
        <Choice label={t('Speed')} value={speed} onChange={setSpeed} options={[[1, '1×'], [0.5, '½×'], [0.25, '¼×'], [0.1, '⅒×']]} />
      </div>
      {steps.landings.length > 1 ? <p className="note">{t('Both land on the same foot at the same moment: B is played faster or slower to keep in step with A. The bar shows the landings of A.')}</p>
        : <p className="warning">{t('Too few landings of the same foot were found in both, so the videos only start together and do not keep in step.')}</p>}
    </section>
  );
}

function Side({ letter, of: { analysis, summary, video: file }, video, playhead, playing, layers, mirrored = false, onClick }: {
  letter: string; of: Loaded; video: VideoRef; playhead: Playhead; playing: boolean; layers: Layers; mirrored?: boolean; onClick: () => void;
}) {
  const data = analysis.report.charts, { rows, fps } = data, url = useBlobUrl(file);
  const stage = useRef<HTMLDivElement>(null), scene = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [broken, setBroken] = useState(false);
  // Always close to the runner: only at one size do two of them compare
  const crops = useMemo(() => followRunner(rows, fps), [rows, fps]);
  const draw = useCallback(() => {
    paint({ stage: stage.current, scene: scene.current, canvas: canvas.current }, data, { row: playhead.row, time: playable(video)?.currentTime, crop: crops[playhead.row], layers, mirrored });
  }, [data, crops, layers, mirrored, playhead, video]);
  useEffect(() => { draw(); return playhead.subscribe(draw); }, [draw, playhead]);
  useEffect(() => {
    const watch = new ResizeObserver(draw);
    if (stage.current) watch.observe(stage.current);
    return () => watch.disconnect();
  }, [draw]);
  // The skeleton goes by the frame that is seen, not by the clock, so that it never leaves the body
  useEffect(() => {
    const at = video.current;
    if (!at || !playing) return;
    let request = 0;
    const frame = (_: number, meta: { mediaTime: number }) => {
      request = at.requestVideoFrameCallback(frame);
      if (!at.paused && !at.seeking) playhead.set(rowOf(data, meta.mediaTime));
      draw();
    };
    request = at.requestVideoFrameCallback(frame);
    return () => at.cancelVideoFrameCallback(request);
  }, [data, playing, url, playhead, draw, video]);
  return (
    <figure style={{ '--aspect': data.aspect } as React.CSSProperties}>
      <div ref={stage} className="stage" style={{ aspectRatio: data.aspect }} onClick={onClick}>
        <div ref={scene} className={`scene${mirrored ? ' mirrored' : ''}`}>
          {url && <video ref={video} src={url} playsInline muted preload="auto" onSeeked={draw} onError={() => { setBroken(true); draw(); }}
            onLoadedData={e => { e.currentTarget.currentTime = rows[playhead.row].t + 0.002; }} />}
        </div>
        <canvas ref={canvas} />
      </div>
      <figcaption><b className="letter" aria-hidden="true">{letter}</b><span className="sr-only">{summary.name}</span><Time data={data} playhead={playhead} />
        {(broken || !file) && <small>{file ? t('This browser cannot play the video, so only the skeleton is shown.') : t('The video is not in your folder, so only the skeleton is shown.')}</small>}</figcaption>
    </figure>
  );
}

// ── What differs ─────────────────────────────────────────────────────────────

type Compared = { key: string; name: string; unit: string; digits: number; a: number | null; b: number | null; doubtA?: boolean; doubtB?: boolean };

const pointsOf = (e: TechniqueEvaluation, area: string) => e.categories.find(c => c.name_en === area && c.weight > 0)?.score ?? null;
function scores(one: Loaded, two: Loaded): Compared[] {
  const [a, b] = [one, two].map(l => noSteps(l.analysis.report.run) ? null : l.analysis.report.evaluation);
  const areas = [...new Set([a, b].flatMap(e => e?.categories.map(c => c.name_en) ?? []))];
  return [
    { key: 'all', name: t('Score'), a: a && scoreOf(a), b: b && scoreOf(b) },
    ...areas.map(area => ({ key: area, name: said(area), a: a && pointsOf(a, area), b: b && pointsOf(b, area) })),
  ].map(row => ({ ...row, unit: '', digits: 0 }));
}
const measured = (rows: Row[], a: RunMetrics, b: RunMetrics): Compared[] =>
  rows.map(([key, name, unit, digits]) => ({ key, name: t(name), unit, digits, a: a[key] ?? null, b: b[key] ?? null, doubtA: !!doubtful(a, key), doubtB: !!doubtful(b, key) }));

function Differences({ one, two }: { one: Loaded; two: Loaded }) {
  const a = one.analysis.report, b = two.analysis.report;
  const groups = [[t('Technique'), scores(one, two)] as const, ...GROUPS.map(([title, rows]) => [t(title), measured(rows, a.run, b.run)] as const)]
    .map(([title, rows]) => [title, rows.filter(r => r.a !== null || r.b !== null)] as const).filter(([, rows]) => rows.length);
  const wrong = [['A', a.run], ['B', b.run]].flatMap(([letter, run]) => noSteps(run as RunMetrics) || notARun(run as RunMetrics) ? [letter as string] : []);
  const strikes = [a, b].map(r => r.run.foot_strike_pattern ? plain(r.run.foot_strike_pattern) : '–');
  return (
    <section className="card pad">
      <header className="card-head"><h2>{t('What differs')}</h2></header>
      <div className="notes">
        {wrong.map(letter => <p key={letter} className="warning">{t('The results of {letter} cannot be right, so nothing can be told from its differences.', { letter })}</p>)}
        {a.run.camera_view !== b.run.camera_view && <p className="warning">{t('The two were filmed from different sides, so neither their angles nor their scores compare.')}</p>}
        {hiddenBySlowMotion(a.run) !== hiddenBySlowMotion(b.run) && <p className="warning">{t('One of the two is in slow motion, which hides the cadence or the times of contact and flight, so their scores do not compare.')}</p>}
        {(a.evaluation.fps_warning || b.evaluation.fps_warning) && <p className="warning">{t('Few frames per second: times of contact and flight are only rough. Record at 60 or more.')}</p>}
      </div>
      <div className="table-wrap">
        <table className="versus">
          <thead><tr><th>{t('Metric')}</th><th>A<small>{one.summary.name}</small></th><th>B<small>{two.summary.name}</small></th><th>{t('Difference')}</th></tr></thead>
          {groups.map(([title, rows]) => (
            <tbody key={title}>
              <tr className="group"><th scope="rowgroup" colSpan={4}>{title}</th></tr>
              {rows.map(r => (
                <tr key={r.key}><th scope="row">{r.name}</th><td><Shown row={r} value={r.a} doubt={r.doubtA} /></td><td><Shown row={r} value={r.b} doubt={r.doubtB} /></td><td><Less row={r} /></td></tr>
              ))}
            </tbody>
          ))}
          {strikes.some(s => s !== '–') && <tbody><tr><th scope="row">{t('How the feet land')}</th><td>{strikes[0]}</td><td>{strikes[1]}</td><td>–</td></tr></tbody>}
        </table>
      </div>
      <p className="note">{t('The difference is B less A. A small one may be chance: it tells most of videos filmed from the same side, at a similar pace.')}</p>
    </section>
  );
}

const Shown = ({ row: { unit, digits }, value, doubt }: { row: Compared; value: number | null; doubt?: boolean }) =>
  value === null ? <>–</> : <><Value value={value} unit={unit} digits={digits} />{doubt && ' ⚠'}</>;
/** Of the values as they are shown, or the three numbers would not add up. */
function Less({ row: { a, b, unit, digits } }: { row: Compared }) {
  if (a === null || b === null) return <>–</>;
  const less = Number(b.toFixed(digits)) - Number(a.toFixed(digits));
  return <b>{number(less, digits, { signDisplay: 'exceptZero' })}{unit === '°' && '°'}</b>;
}
