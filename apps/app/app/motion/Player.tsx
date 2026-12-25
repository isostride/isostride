import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { type ChartsData, dot, drawOverlay, JOINT_NAMES, label, type Layers, LAYERS, MEASURE, median, type Place, stillShown } from '@isostride/core/motion';
import { msg, number, t } from '@isostride/core/i18n';
import { language, type Text } from './text';
import { Icon, type IconName } from './icons';
import { Menu } from './Menu';
import { readPref, writePref } from './prefs';
import { Choice } from './RunnerForm';
import { contacts, distanceBetween, followRunner, landingFrom, type Playhead, rowAt, type Spot, WHOLE } from './timeline';
import { clock } from './words';

const LAYER_NAMES: Record<keyof Layers, Text> = {
  skeleton: msg('Skeleton'), angles: msg('Joint angles'), trunk: msg('Lean of the trunk'), ankleLean: msg('Lean of the whole body'), projection3d: msg('3D model'),
};
const LAYERS_KEY = 'motion.layers';
function keptLayers(): Layers {
  const usual: Layers = { skeleton: true, angles: true, trunk: false, ankleLean: false, projection3d: false };
  try { return { ...usual, ...JSON.parse(readPref(LAYERS_KEY) ?? '{}') as Partial<Layers> }; } catch { return usual; }
}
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
  const [layers, setLayers] = useState(keptLayers);
  const [playing, setPlaying] = useState(false);
  const [broken, setBroken] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [picture, setPicture] = useState<'video' | 'depth' | 'strobe'>('video');
  const [turning, setTurning] = useState(false);
  const [yaw, setYaw] = useState(0);
  const [measuring, setMeasuring] = useState(false);
  const [spots, setSpots] = useState<Spot[]>([]);
  const in3d = useMemo(() => rows.some(r => r.lhp?.length === 6), [rows]), scaled = in3d || !!data.scaleX;
  // Measured again without a height the run has no 3D and no centimetres, and a tool that needs them could not be put off
  if (turning && !in3d) setTurning(false);
  if (measuring && !scaled) setMeasuring(false);
  // Or without the picture that is shown
  if ((picture === 'strobe' && !strobe) || (picture === 'depth' && !depth)) setPicture('video');
  /** The video has played since the last jump to a row, so that a frame may still come after a pause. */
  const played = useRef(false);
  const crops = useMemo(() => followRunner(rows, fps), [rows, fps]);
  // Where the runner is small in the picture, it starts close
  const [follow, setFollow] = useState(() => median(crops.map(c => c.size)) < 0.55);
  const shownYaw = turning ? yaw : 0;

  // ── Drawing ──
  /** Close to the runner, except where a joint measured in another frame would be out of the picture. */
  const cropNow = useCallback(() => follow && !(measuring && spots.some(s => s.row !== playhead.row)) ? crops[playhead.row] : WHOLE,
    [follow, measuring, spots, crops, playhead]);
  const draw = useCallback(() => {
    const at = canvas.current, box = stage.current;
    if (!at || !box || !scene.current) return;
    const { clientWidth: width, clientHeight: height } = box, sharp = devicePixelRatio || 1;
    if (at.width !== Math.round(width * sharp) || at.height !== Math.round(height * sharp)) {
      at.width = Math.round(width * sharp);
      at.height = Math.round(height * sharp);
    }
    const crop = cropNow(), zoom = 1 / crop.size;
    scene.current.style.transform = crop !== WHOLE ? `scale(${zoom}) translate(${-crop.x * 100}%, ${-crop.y * 100}%)` : '';
    const place: Place = { x: -crop.x * zoom * width, y: -crop.y * zoom * height, width: width * zoom, height: height * zoom, unit: Math.min(1.15, Math.max(0.7, width / 800)), comma: language() === 'pl' };
    const ctx = at.getContext('2d')!;
    ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const row = rows[playhead.row], time = video.current?.currentTime ?? row.t;
    // Outside the analysed part, and where the runner is not seen, there is nothing to draw
    if (time >= rows[0].t - 0.02 && stillShown(row, time, fps))
      drawOverlay(ctx, row, place, turning ? { ...layers, projection3d: true } : layers, data, shownYaw);
    if (measuring) drawMeasures(ctx, data, spots, place);
  }, [rows, fps, data, cropNow, layers, turning, shownYaw, measuring, spots, playhead]);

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

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || on.closest('input:not([type=range]), select, textarea, dialog, [contenteditable]')) return;
      // They have their own use for the key; the timeline has none for Shift
      if (e.key === ' ' ? on.closest('button, a, summary') : on.closest('input') && !(e.shiftKey && on.closest('.scrubber'))) return;
      const table = on.closest('.table-wrap');
      if (table && table.scrollWidth > table.clientWidth) return;   // the arrows scroll it
      if (e.key === ' ') toggle();
      else if (e.key === 'ArrowRight') { if (e.shiftKey) land(1); else step(1); }
      else if (e.key === 'ArrowLeft') { if (e.shiftKey) land(-1); else step(-1); }
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [toggle, land, step]);

  // ── Measuring and turning ──
  /** A click, not a press: a finger that scrolls the page over the video presses it too. */
  const click = (e: React.MouseEvent) => {
    if (turning) return;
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
  const drag = (e: React.PointerEvent) => {
    if (turning && e.buttons) setYaw(v => Math.min(180, Math.max(-180, v + e.movementX * 0.5)));
  };
  const change = (next: Layers) => { setLayers(next); writePref(LAYERS_KEY, JSON.stringify(next)); };

  if (picture === 'strobe' && strobe) return (
    <div className="player">
      <div className="toolbar"><Tool icon="video" text={t('Back to the video')} on={false} onClick={() => setPicture('video')} /></div>
      <img className="stage" src={strobe} alt={t('All landings of the run in one picture')} />
    </div>
  );
  return (
    <div className="player">
      <div className="toolbar">
        <Menu className="tool" title={<><Icon of="depth" size={16} />{t('Layers')}</>}>
          {LAYERS.filter(l => l !== 'projection3d' || in3d).map(l => (
            <label key={l} className="check"><input type="checkbox" checked={layers[l]} onChange={e => change({ ...layers, [l]: e.target.checked })} /><span>{t(LAYER_NAMES[l])}</span></label>
          ))}
        </Menu>
        <Tool icon="follow" text={t('Follow')} title={t('Keeps the runner in the middle, at one size')} on={follow} onClick={() => setFollow(!follow)} />
        <Tool icon="measure" text={t('Ruler')} on={measuring} disabled={!scaled}
          title={scaled ? t('Distance between two joints, also at different moments') : t('Needs the height of the runner')}
          onClick={() => { video.current?.pause(); setMeasuring(!measuring); setSpots([]); setTurning(false); }} />
        {in3d && <Tool icon="turn" text={t('Turn')} title={t('The skeleton from any side')} on={turning}
          onClick={() => { setTurning(!turning); setYaw(turning ? 0 : 45); setMeasuring(false); }} />}
        {depth && <Tool icon="depth" text={t('Depth')} on={picture === 'depth'} onClick={() => setPicture(picture === 'depth' ? 'video' : 'depth')} />}
        {strobe && <Tool icon="strobe" text={t('Whole run')} on={false} onClick={() => { setPlaying(false); setPicture('strobe'); }} />}
      </div>

      <div ref={stage} className={`stage${measuring ? ' measuring' : turning ? ' turning' : ''}`} style={{ aspectRatio: data.aspect, '--aspect': data.aspect } as React.CSSProperties}
        onClick={click} onPointerDown={e => { if (turning) e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={drag}>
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
      {turning && (
        <label className="turn"><Icon of="turn" size={16} />
          <input type="range" min={-180} max={180} value={yaw} aria-label={t('Turn')} onChange={e => setYaw(Number(e.target.value))} />
          <output>{Math.round(yaw)}°</output>
        </label>
      )}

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

function Tool({ icon, text, title, on, disabled, onClick }: { icon: IconName; text: string; title?: string; on: boolean; disabled?: boolean; onClick: () => void }) {
  return <button type="button" className={`tool${on ? ' on' : ''}`} aria-pressed={on} title={title} disabled={disabled} onClick={onClick}><Icon of={icon} size={16} />{text}</button>;
}
function Round({ icon, text, main, onClick }: { icon: IconName; text: string; main?: boolean; onClick: () => void }) {
  return <button type="button" className={`round${main ? ' main' : ''}`} title={text} aria-label={text} onClick={onClick}><Icon of={icon} size={main ? 20 : 17} /></button>;
}

export const useRow = (playhead: Playhead) => useSyncExternalStore(playhead.subscribe, () => playhead.row);

function Time({ data, playhead }: { data: ChartsData; playhead: Playhead }) {
  const row = useRow(playhead);
  return <span className="time"><b>{clock(data.rows[row].t, 2)}</b> · {t('frame {n}', { n: data.rows[row].f })}</span>;
}

function Scrubber({ data, playhead, range, onSeek }: { data: ChartsData; playhead: Playhead; range: [number, number] | null; onSeek: (row: number) => void }) {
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
        const [along, up, aside] = found.parts.map(v => v === null ? '' : number(v, 1));
        label(ctx, `${number(found.cm, 1)} cm${found.in3d ? ' · 3D' : ''}`, x, y - 12 * unit, MEASURE.line, unit * 1.15, true);
        label(ctx, `${found.alongRun ? t('along') : '↔'} ${along}  ↕ ${up}${aside ? `  ${found.alongRun ? t('aside') : '⤢'} ${aside}` : ''}`, x, y + 10 * unit, MEASURE.parts, unit * 0.9, true);
      }
      dot(ctx, b, 5 * unit, MEASURE.joint, MEASURE.line, 2 * unit);
    }
    dot(ctx, a, 5 * unit, MEASURE.joint, MEASURE.line, 2 * unit);
  }
}
