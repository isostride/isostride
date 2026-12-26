import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { type ChartsData, dot, JOINT_NAMES, label, MEASURE, median, type Place } from '@isostride/core/motion';
import { msg, number, t } from '@isostride/core/i18n';
import { Icon, type IconName } from './icons';
import { useKeys } from './keys';
import { LayersMenu, useLayers } from './layers';
import { Choice } from './RunnerForm';
import { paint } from './stage';
import { contacts, distanceBetween, followRunner, landingFrom, type Playhead, rowAt, type Spot, WHOLE } from './timeline';
import { clock } from './words';

const REACH = 26;   // pixels from a joint that still count as on it

interface Props {
  data: ChartsData;
  video: string;
  depth?: string;
  strobe?: string;
  playhead: Playhead;
  /** Rows; played over and over. */
  range: [number, number] | null;
}

export function Player({ data, video: videoUrl, depth, strobe, playhead, range }: Props) {
  const { rows, fps } = data;
  const video = useRef<HTMLVideoElement>(null), depthVideo = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null), scene = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [layers, setLayers] = useLayers();
  const [playing, setPlaying] = useState(false);
  const [broken, setBroken] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [picture, setPicture] = useState<'video' | 'depth' | 'strobe'>('video');
  const [measuring, setMeasuring] = useState(false);
  const [spots, setSpots] = useState<Spot[]>([]);
  const scaled = !!data.scaleX;
  // Measured again without a height the run has no centimetres, and the ruler, which needs them, could not be put off
  if (measuring && !scaled) setMeasuring(false);
  // Or without the picture that is shown
  if ((picture === 'strobe' && !strobe) || (picture === 'depth' && !depth)) setPicture('video');
  /** The video has played since the last jump to a row, so that a frame may still come after a pause. */
  const played = useRef(false);
  const crops = useMemo(() => followRunner(rows, fps), [rows, fps]);
  // Where the runner is small in the picture, it starts close
  const [follow, setFollow] = useState(() => median(crops.map(c => c.size)) < 0.55);

  // ── Drawing ──
  /** Close to the runner, except where a joint measured in another frame would be out of the picture. */
  const cropNow = useCallback(() => follow && !(measuring && spots.some(s => s.row !== playhead.row)) ? crops[playhead.row] : WHOLE,
    [follow, measuring, spots, crops, playhead]);
  const draw = useCallback(() => {
    const drawn = paint({ stage: stage.current, scene: scene.current, canvas: canvas.current }, data, { row: playhead.row, time: video.current?.currentTime, crop: cropNow(), layers });
    if (drawn && measuring) drawMeasures(drawn.ctx, data, spots, drawn.place);
  }, [data, cropNow, layers, measuring, spots, playhead]);

  useLayoutEffect(draw, [draw, picture]);
  useEffect(() => playhead.subscribe(draw), [playhead, draw]);
  useEffect(() => {
    const watch = new ResizeObserver(draw);
    if (stage.current) watch.observe(stage.current);
    return () => watch.disconnect();
  }, [draw, picture]);

  // ── Time ──
  const first = range?.[0] ?? 0, last = range?.[1] ?? rows.length - 1;
  const seek = useCallback((row: number) => {
    const to = Math.min(Math.max(row, 0), rows.length - 1), at = video.current;
    // A little after the start of the frame, or rounding would show the one before
    if (at) at.currentTime = rows[to].t + 0.002;
    played.current = false;
    playhead.set(to);
  }, [rows, playhead]);

  /** The charts ask for a row too, also while the video plays. */
  useEffect(() => {
    playhead.go = seek;
    return () => { playhead.go = playhead.set; };
  }, [playhead, seek]);

  useEffect(() => {
    const at = video.current;
    if (!at) return;
    let request = 0;
    const frame = (_: number, meta: { mediaTime: number }) => {
      request = at.requestVideoFrameCallback(frame);
      const row = rowAt(rows, meta.mediaTime);
      if (at.paused) {
        // The last frame before a pause may be shown after it
        if (played.current && !at.seeking && row >= 0) playhead.set(Math.min(row, last));
        return draw();
      }
      played.current = true;
      if (row > last || meta.mediaTime > rows[last].t + 0.5 / fps) {
        if (range) at.currentTime = rows[first].t + 0.002;
        // A screen may skip the last frames of a fast video: the last one is shown, and playing starts anew from the first
        else { at.pause(); seek(last); }
        return;
      }
      playhead.set(Math.max(row, 0));
      const deep = depthVideo.current;
      if (deep && Math.abs(deep.currentTime - meta.mediaTime) > 0.08) deep.currentTime = meta.mediaTime;
    };
    request = at.requestVideoFrameCallback(frame);
    return () => at.cancelVideoFrameCallback(request);
  }, [rows, fps, first, last, range, playhead, draw, seek, picture]);   // after the picture of the whole run the video is a new element

  useEffect(() => { if (video.current) video.current.playbackRate = speed; if (depthVideo.current) depthVideo.current.playbackRate = speed; }, [speed, picture]);

  /** A part up to the end of the video has no frame after it that would tell to go back. */
  const ended = () => {
    if (!range) return seek(last);
    seek(first);
    void video.current?.play().catch(() => setPlaying(false));
  };

  const toggle = useCallback(() => {
    const at = video.current;
    if (!at) return;
    if (!at.paused) return at.pause();
    if (playhead.row >= last || playhead.row < first) seek(first);
    void at.play().catch(() => setPlaying(false));
  }, [first, last, playhead, seek]);
  const land = useCallback((direction: 1 | -1) => {
    video.current?.pause();
    const to = landingFrom(data, playhead.row, direction);
    if (to !== null) seek(to);
  }, [data, playhead, seek]);
  const step = useCallback((by: number) => { video.current?.pause(); seek(playhead.row + by); }, [playhead, seek]);

  useKeys({ step, land, toggle });

  // ── Measuring ──
  /** A click, not a press: a finger that scrolls the page over the video presses it too. */
  const click = (e: React.MouseEvent) => {
    if (!measuring) return toggle();
    const box = stage.current!.getBoundingClientRect(), crop = cropNow();
    const x = e.clientX - box.left, y = e.clientY - box.top, row = rows[playhead.row];
    let best: Spot | null = null, least = REACH;
    for (const joint of JOINT_NAMES) {
      const at = row[joint];
      if (!at) continue;
      const away = Math.hypot((at[0] - crop.x) / crop.size * box.width - x, (at[1] - crop.y) / crop.size * box.height - y);
      if (away < least) { least = away; best = { row: playhead.row, joint }; }
    }
    if (best) setSpots([...spots, best]);
  };

  if (picture === 'strobe' && strobe) return (
    <div className="player">
      <div className="toolbar"><Tool icon="video" text={t('Back to the video')} on={false} onClick={() => setPicture('video')} /></div>
      <img className="stage" src={strobe} alt={t('All landings of the run in one picture')} />
    </div>
  );
  return (
    <div className="player">
      <div className="toolbar">
        <LayersMenu layers={layers} onChange={setLayers} />
        <Tool icon="follow" text={t('Follow')} title={t('Keeps the runner in the middle, at one size')} on={follow} onClick={() => setFollow(!follow)} />
        <Tool icon="measure" text={t('Ruler')} on={measuring} disabled={!scaled}
          title={scaled ? t('Distance between two joints, also at different moments') : t('Needs the height of the runner')}
          onClick={() => { video.current?.pause(); setMeasuring(!measuring); setSpots([]); }} />
        {depth && <Tool icon="depth" text={t('Depth')} on={picture === 'depth'} onClick={() => setPicture(picture === 'depth' ? 'video' : 'depth')} />}
        {strobe && <Tool icon="strobe" text={t('Whole run')} on={false} onClick={() => { setPlaying(false); setPicture('strobe'); }} />}
      </div>

      <div ref={stage} className={`stage${measuring ? ' measuring' : ''}`} style={{ aspectRatio: data.aspect, '--aspect': data.aspect } as React.CSSProperties}
        onClick={click}>
        <div ref={scene} className="scene">
          <video ref={video} src={videoUrl} playsInline muted preload="auto"
            onLoadedData={() => { seek(playhead.row); draw(); }} onSeeked={draw} onError={() => setBroken(true)}
            onPlay={() => { setPlaying(true); void depthVideo.current?.play().catch(() => {}); }}
            onPause={() => { setPlaying(false); depthVideo.current?.pause(); }} onEnded={ended}
            onSeeking={e => { if (depthVideo.current) depthVideo.current.currentTime = e.currentTarget.currentTime; }} />
          {picture === 'depth' && <video ref={depthVideo} src={depth} className="depth" playsInline muted preload="auto"
            onLoadedData={e => { e.currentTarget.currentTime = video.current!.currentTime; if (!video.current!.paused) void e.currentTarget.play(); }} />}
        </div>
        <canvas ref={canvas} />
        {broken && <p className="stage-note">{t('This browser cannot play the video. The charts and the metrics work.')}</p>}
        {measuring && <p className="stage-note">{spots.length % 2 ? t('Now the second joint, here or in another frame') : t('Click a joint')}</p>}
      </div>

      <Scrubber data={data} playhead={playhead} range={range} onSeek={row => { video.current?.pause(); seek(row); }} />
      <div className="controls">
        <Round icon="previousLanding" text={t('Previous landing')} onClick={() => land(-1)} />
        <Round icon="back" text={t('Previous frame')} onClick={() => step(-1)} />
        <Round icon={playing ? 'pause' : 'play'} text={t(playing ? msg('Pause') : msg('Play'))} main onClick={toggle} />
        <Round icon="forward" text={t('Next frame')} onClick={() => step(1)} />
        <Round icon="nextLanding" text={t('Next landing')} onClick={() => land(1)} />
        <Time data={data} playhead={playhead} />
        <span className="spacer" />
        <Choice label={t('Speed')} value={speed} onChange={setSpeed} options={[[1, '1×'], [0.5, '½×'], [0.25, '¼×'], [0.1, '⅒×']]} />
      </div>
    </div>
  );
}

export function Tool({ icon, text, title, on, disabled, onClick }: { icon: IconName; text: string; title?: string; on: boolean; disabled?: boolean; onClick: () => void }) {
  return <button type="button" className={`tool${on ? ' on' : ''}`} aria-pressed={on} title={title} disabled={disabled} onClick={onClick}><Icon of={icon} size={16} />{text}</button>;
}
export function Round({ icon, text, main, onClick }: { icon: IconName; text: string; main?: boolean; onClick: () => void }) {
  return <button type="button" className={`round${main ? ' main' : ''}`} title={text} aria-label={text} onClick={onClick}><Icon of={icon} size={main ? 20 : 17} /></button>;
}

export const useRow = (playhead: Playhead) => useSyncExternalStore(playhead.subscribe, () => playhead.row);

export function Time({ data, playhead }: { data: ChartsData; playhead: Playhead }) {
  const row = useRow(playhead);
  return <span className="time"><b>{clock(data.rows[row].t, 2)}</b> · {t('frame {n}', { n: data.rows[row].f })}</span>;
}

export function Scrubber({ data, playhead, range, onSeek }: { data: ChartsData; playhead: Playhead; range: [number, number] | null; onSeek: (row: number) => void }) {
  const row = useRow(playhead), most = Math.max(1, data.rows.length - 1);
  const share = (r: number) => `${100 * r / most}%`;
  const steps = useMemo(() => contacts(data), [data]);
  return (
    <div className="scrubber">
      {range && <i className="part" style={{ left: share(range[0]), width: share(range[1] - range[0]) }} />}
      {steps.map(c => <i key={`${c.side}${c.from}`} className={c.side} style={{ left: share(c.from), width: `max(3px, ${share(c.to - c.from)})` }} />)}
      <input type="range" min={0} max={most} value={row} aria-label={t('Time')} aria-valuetext={clock(data.rows[row].t, 2)}
        style={{ '--at': row / most } as React.CSSProperties} onChange={e => onSeek(Number(e.target.value))} />
    </div>
  );
}

function drawMeasures(ctx: CanvasRenderingContext2D, data: ChartsData, spots: Spot[], place: Place) {
  const { unit } = place;
  const at = (s: Spot): [number, number] => {
    const joint = data.rows[s.row][s.joint]!;
    return [place.x + joint[0] * place.width, place.y + joint[1] * place.height];
  };
  for (let i = 0; i < spots.length; i += 2) {
    const a = at(spots[i]), second = spots[i + 1];
    if (second) {
      const b = at(second), found = distanceBetween(data, spots[i], second);
      ctx.strokeStyle = MEASURE.line;
      ctx.lineWidth = 2 * unit;
      ctx.setLineDash([5 * unit, 4 * unit]);
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
      ctx.setLineDash([]);
      if (found) {
        const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
        label(ctx, `${number(found.cm, 1)} cm`, x, y - 12 * unit, MEASURE.line, unit * 1.15, true);
        label(ctx, `↔ ${number(found.across, 1)}  ↕ ${number(found.up, 1)}`, x, y + 10 * unit, MEASURE.parts, unit * 0.9, true);
      }
      dot(ctx, b, 5 * unit, MEASURE.joint, MEASURE.line, 2 * unit);
    }
    dot(ctx, a, 5 * unit, MEASURE.joint, MEASURE.line, 2 * unit);
  }
}
