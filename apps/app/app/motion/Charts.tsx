import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import type { ChartsData, SeriesKey, View } from '@isostride/core/motion';
import { msg, number, t } from '@isostride/core/i18n';
import type { Text } from './text';
import { readPref, writePref } from './prefs';
import { useRow } from './Player';
import { contacts, type Playhead, rowAt, slowAt, ticks } from './timeline';
import { clock, sideName } from './words';

interface Band {
  id: string;
  name: Text;
  unit: '°' | '%';
  /** Left and right, or a single line. */
  series: [key: SeriesKey, side: 'left' | 'right' | null, name?: Text][];
  /** Values worth knowing, drawn as thin lines. */
  marks?: number[];
}
const BANDS: Band[] = [
  { id: 'knee', name: msg('Knee'), unit: '°', series: [['kL', 'left'], ['kR', 'right']], marks: [170] },
  { id: 'hip', name: msg('Hip'), unit: '°', series: [['hL', 'left'], ['hR', 'right']] },
  { id: 'ankle', name: msg('Ankle'), unit: '°', series: [['aL', 'left'], ['aR', 'right']] },
  { id: 'trunk', name: msg('Lean of the trunk'), unit: '°', series: [['trk', null]], marks: [5, 10] },
  { id: 'vertical', name: msg('Height of the hips'), unit: '%', series: [['vert', null]] },
  { id: 'feet', name: msg('Height of the feet'), unit: '%', series: [['fLy', 'left'], ['fRy', 'right']] },
  { id: 'thighs', name: msg('Between the thighs'), unit: '°', series: [['tsep', null]], marks: [30, 55] },
  { id: 'swing', name: msg('Swing of the arms'), unit: '°', series: [['aswL', 'left'], ['aswR', 'right']], marks: [20, 45] },
  { id: 'elbow', name: msg('Elbow'), unit: '°', series: [['armL', 'left'], ['armR', 'right']] },
  { id: 'rotation', name: msg('Rotation'), unit: '°', series: [['trot', null, msg('trunk')], ['hrot', null, msg('hips')]], marks: [0] },
  { id: 'pelvis', name: msg('Tilt of the pelvis'), unit: '°', series: [['pdrop', null]], marks: [0] },
];
const USUAL = ['knee', 'hip', 'ankle', 'trunk', 'vertical'];
const KEY = 'motion.bands';
const HEIGHT = 92, PAD = 10, AXIS = 44;
/** Over the parts in slow motion. */
const HATCH = 'repeating-linear-gradient(135deg, var(--axis-strong) 0 1px, transparent 1px 7px)';

const colourOf = (band: Band, i: number) =>
  // i18n-ignore: colours
  band.series[i][1] ? `var(--series-${band.series[i][1] === 'left' ? 1 : 2})` : band.series.length > 1 ? `var(--series-${i ? 5 : 3})` : 'var(--series-3)';
/** Shares of the picture count from its top. */
const shown = (band: Band, v: number) => band.unit === '%' ? (1 - v) * 100 : v;

export function Charts({ data, view, playhead, range, onRange }: {
  data: ChartsData; view: View; playhead: Playhead; range: [number, number] | null; onRange: (r: [number, number] | null) => void;
}) {
  const { rows } = data;
  const plot = useRef<HTMLDivElement>(null), cursor = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  const [on, setOn] = useState(() => (readPref(KEY)?.split(',') ?? USUAL));
  const [hover, setHover] = useState<{ row: number; band: string; x: number; y: number } | null>(null);
  const pressed = useRef<number | null>(null), before = useRef(range), head = useRef<HTMLElement>(null);

  const available = useMemo(() => BANDS.filter(b => b.series.some(([k]) => rows.filter(r => r[k] !== null).length > rows.length / 5)), [rows]);
  const bands = available.filter(b => on.includes(b.id));
  const toggle = (id: string) => {
    const next = on.includes(id) ? on.filter(b => b !== id) : [...on, id];
    setOn(next);
    writePref(KEY, next.join(','));
  };

  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    watch.observe(plot.current!);
    return () => watch.disconnect();
  }, []);

  const [from, to] = zoom ?? [0, rows.length - 1];
  const t0 = rows[from].t, t1 = rows[to].t, wide = Math.max(1, width - AXIS);
  const at = (time: number) => AXIS + (time - t0) / (t1 - t0 || 1) * wide;
  const x = (row: number) => at(rows[row].t);

  useEffect(() => {
    const move = () => {
      const row = playhead.row, inside = row >= from && row <= to;
      if (!cursor.current) return;
      cursor.current.style.transform = `translateX(${x(row)}px)`;
      cursor.current.style.display = inside ? '' : 'none';
    };
    move();
    return playhead.subscribe(move);
  });

  const rowUnder = (e: React.PointerEvent) => {
    const box = plot.current!.getBoundingClientRect();
    const time = t0 + (e.clientX - box.left - AXIS) / wide * (t1 - t0);
    const before = Math.max(rowAt(rows, time), 0), after = Math.min(before + 1, rows.length - 1);
    const nearest = time - rows[before].t > rows[after].t - time ? after : before;
    return Math.min(Math.max(nearest, from), to);
  };
  const down = (e: React.PointerEvent) => {
    if (e.button) return;
    pressed.current = rowUnder(e);
    before.current = range;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const row = rowUnder(e), start = pressed.current;
    if (start !== null && Math.abs(x(row) - x(start)) > 5) onRange(start < row ? [start, row] : [row, start]);
    const box = plot.current!.getBoundingClientRect(), y = e.clientY - box.top;
    setHover({ row, x: e.clientX - box.left, y, band: bands[Math.floor((y - LANE) / HEIGHT)]?.id ?? '' });
  };
  const up = (e: React.PointerEvent) => {
    const row = rowUnder(e), start = pressed.current;
    pressed.current = null;
    if (start !== null && Math.abs(x(row) - x(start)) <= 5) { onRange(null); playhead.go(row); }
  };

  /** The same as dragging, from the keyboard and on a small screen: a part begins or ends at the frame that is shown. */
  const cut = (end: 0 | 1) => {
    const { row } = playhead, [a, b] = range ?? [from, to];
    onRange(end ? [a < row ? a : from, row] : [row, b > row ? b : to]);
  };
  // Not at a frame outside of what is zoomed in on, nor where nothing is left on that side
  const canBegin = useSyncExternalStore(playhead.subscribe, () => playhead.row >= from && playhead.row < to);
  const canEnd = useSyncExternalStore(playhead.subscribe, () => playhead.row > from && playhead.row <= to);

  /** The button pressed goes away with what it did, and the focus with it. */
  const then = (act: () => void) => () => { flushSync(act); head.current?.querySelector<HTMLElement>('button:enabled')?.focus({ preventScroll: true }); };

  const steps = useMemo(() => contacts(data), [data]);
  const timeTicks = ticks(t0, t1, Math.max(2, Math.floor(wide / 90)));
  const digits = timeTicks.length > 1 && timeTicks[1] - timeTicks[0] < 1 ? (timeTicks[1] - timeTicks[0] < 0.0099 ? 3 : timeTicks[1] - timeTicks[0] < 0.099 ? 2 : 1) : 0;
  const hovered = hover && bands.find(b => b.id === hover.band);
  const step = hover && !hovered ? steps.find(c => hover.row >= c.from && hover.row <= c.to && (c.side === 'left') === (hover.y < LANE / 2)) : undefined;

  return (
    <section className="card pad charts">
      <header ref={head} className="card-head">
        <h2>{t('Charts')}</h2>
        <span className="legend"><i className="left" />{sideName('left')}<i className="right" />{sideName('right')}
          {data.slow && <><i style={{ height: 13, verticalAlign: -2, background: HATCH }} />{t('slow motion')}</>}</span>
        <span className="spacer" />
        <button type="button" className="btn sm" disabled={!canBegin} title={t('Select from the frame that is shown')} onClick={() => cut(0)}>{t('From here')}</button>
        <button type="button" className="btn sm" disabled={!canEnd} title={t('Select up to the frame that is shown')} onClick={() => cut(1)}>{t('Up to here')}</button>
        {range && !zoom && range[1] - range[0] >= 4 && <button type="button" className="btn sm" onClick={then(() => { setZoom(range); onRange(null); })}>{t('Zoom in')}</button>}
        {zoom && <button type="button" className="btn sm" onClick={then(() => setZoom(null))}>{t('Whole run')}</button>}
        {range && <button type="button" className="btn sm" onClick={then(() => onRange(null))}>{t('Clear the selection')}</button>}
      </header>
      <div className="chips">
        {available.map(b => (
          <button key={b.id} type="button" className={`chip${on.includes(b.id) ? ' on' : ''}`} aria-pressed={on.includes(b.id)}
            style={{ '--c': b.series.length > 1 && b.series[0][1] ? 'linear-gradient(90deg, var(--series-1) 50%, var(--series-2) 50%)' : colourOf(b, 0) } as React.CSSProperties}
            onClick={() => toggle(b.id)}>{t(b.name)}</button>
        ))}
      </div>
      <div className="bands">
        <div className="band-names">
          <div style={{ height: LANE }}><b>{t('On the ground')}</b></div>
          {bands.map(b => <BandName key={b.id} band={b} data={data} playhead={playhead} />)}
        </div>
        <div className="plot" ref={plot} onPointerDown={down} onPointerMove={move} onPointerUp={up}
          onPointerCancel={() => {
            // The finger scrolls the page: what it marked on its way was not meant
            if (pressed.current !== null) onRange(before.current);
            pressed.current = null;
            setHover(null);
          }} onPointerLeave={() => setHover(null)}>
          {width > 0 && <>
            {range && <div className="selected" style={{ left: x(Math.max(range[0], from)), width: Math.max(0, x(Math.min(range[1], to)) - x(Math.max(range[0], from))) }} />}
            <svg width={width} height={LANE} aria-hidden="true">
              <clipPath id="lane"><rect x={AXIS} width={wide} height={LANE} /></clipPath>
              <g clipPath="url(#lane)">
                {steps.map(c => <rect key={`${c.side}${c.from}`} className={c.side} x={x(c.from)} y={c.side === 'left' ? 4 : 22}
                  width={Math.max(4, x(c.to) - x(c.from))} height={14} rx={4} />)}
              </g>
              <text x={AXIS - 8} y={15}>{t('L')}</text><text x={AXIS - 8} y={33}>{t('R')}</text>
            </svg>
            {bands.map(b => <BandPlot key={b.id} band={b} data={data} from={from} to={to} width={width} x={x} times={timeTicks.map(at)} />)}
            <svg width={width} height={22} className="times" aria-hidden="true">
              {timeTicks.map(v => <text key={v} x={at(v) > width - 20 ? width : at(v)} y={14} style={at(v) > width - 20 ? { textAnchor: 'end' } : undefined}>{clock(v, digits)}</text>)}
            </svg>
            {data.slow?.map(([a, b]) => [at(Math.max(a, t0)), at(Math.min(b, t1))]).filter(([left, right]) => right > left).map(([left, right]) =>
              <div key={left} className="slow" style={{ position: 'absolute', inset: '0 auto 22px', left, width: right - left, background: HATCH, opacity: 0.4, pointerEvents: 'none' }} />)}
            <div ref={cursor} className="cursor" />
            {hover && <div className="crosshair" style={{ transform: `translateX(${x(hover.row)}px)` }} />}
            {hover && (
              <div className="tip" style={{ top: hover.y, ...(hover.x > width / 2 ? { right: width - hover.x + 14 } : { left: hover.x + 14 }) }}>
                <small>{clock(rows[hover.row].t, 2)}{slowAt(data, hover.row) && ` · ${t('slow motion')}`}</small>
                {hovered && hovered.series.map(([k, side, name], i) => (
                  <span key={k}><i style={{ background: colourOf(hovered, i) }} />{side ? sideName(side) : t(name ?? hovered.name)}<b>{valueOf(hovered, rows[hover.row][k])}</b></span>
                ))}
                {step && <span>{sideName(step.side)}</span>}
              </div>
            )}
          </>}
        </div>
      </div>
      {range ? <Selected data={data} range={range} bands={bands} />
        : <p className="note">{t('Each band has its own scale. Click to go to a moment, drag to select a part, or use the buttons “From here” and “Up to here”.')} {view !== 'side' && t('From the front and from behind the bars show only roughly when a foot is on the ground.')}</p>}
    </section>
  );
}
const LANE = 44;

const valueOf = (band: Band, v: number | null) => v === null ? '–' : `${number(shown(band, v), 1)}${band.unit === '%' ? ' %' : '°'}`;

function BandName({ band, data, playhead }: { band: Band; data: ChartsData; playhead: Playhead }) {
  const row = data.rows[useRow(playhead)];
  return (
    <div style={{ height: HEIGHT }}>
      <b>{t(band.name)}</b>
      {band.series.map(([k, side, name], i) => (
        <span key={k}><i style={{ background: colourOf(band, i) }} />{side ? t(side === 'left' ? msg('L') : msg('R')) : name ? t(name) : ''} {valueOf(band, row[k])}</span>
      ))}
    </div>
  );
}

function BandPlot({ band, data, from, to, width, x, times }: {
  band: Band; data: ChartsData; from: number; to: number; width: number; x: (row: number) => number; times: number[];
}) {
  const lines = band.series.map(([k]) => data.rows.slice(from, to + 1).map(r => r[k] === null ? null : shown(band, r[k])));
  const all = lines.flat().filter(v => v !== null);
  if (!all.length) return <svg width={width} height={HEIGHT} />;
  let low = Math.min(...all), high = Math.max(...all);
  if (high - low < 4) { const middle = (low + high) / 2; low = middle - 2; high = middle + 2; }
  const y = (v: number) => HEIGHT - PAD - (v - low) / (high - low) * (HEIGHT - 2 * PAD);
  return (
    <svg width={width} height={HEIGHT} role="img" aria-label={t(band.name)}>
      <rect className="band-ground" x={AXIS} y={3} width={Math.max(0, width - AXIS)} height={HEIGHT - 6} rx={6} />
      {times.map(v => <line key={v} className="grid" x1={v} x2={v} y1={3} y2={HEIGHT - 3} />)}
      {ticks(low, high, 3).map(v => (
        <g key={v}><line className="grid" x1={AXIS} x2={width} y1={y(v)} y2={y(v)} /><text x={AXIS - 8} y={y(v) + 3.5}>{number(v, 0)}</text></g>
      ))}
      {band.marks?.filter(v => v > low && v < high).map(v => <line key={v} className="mark" x1={AXIS} x2={width} y1={y(v)} y2={y(v)} />)}
      {lines.map((values, i) => {
        let path = '', open = false;
        values.forEach((v, k) => {
          if (k && data.rows[from + k].t - data.rows[from + k - 1].t > 0.5) open = false;   // the runner was not seen
          if (v === null) { open = false; return; }
          path += `${open ? 'L' : 'M'}${x(from + k).toFixed(1)} ${y(v).toFixed(1)}`;
          open = true;
        });
        return <path key={band.series[i][0]} d={path} style={{ stroke: colourOf(band, i) }} />;
      })}
    </svg>
  );
}

/** What changes from one end of the selected part to the other. */
function Selected({ data, range, bands }: { data: ChartsData; range: [number, number]; bands: Band[] }) {
  const a = data.rows[range[0]], b = data.rows[range[1]], part = data.rows.slice(range[0], range[1] + 1);
  return (
    <div className="table-wrap">
      <table className="selection">
        <thead><tr>
          <th>{t('Selected: {time} s', { time: number(b.t - a.t, 3) })}{slowAt(data, ...range) && ` · ${t('slow motion')}`}</th>
          <th>{t('Start')}</th><th>{t('End')}</th><th>{t('Change')}</th><th>{t('Least')}</th><th>{t('Most')}</th>
        </tr></thead>
        <tbody>{bands.flatMap(band => band.series.map(([k, side, name], i) => {
          const values = part.flatMap(r => r[k] === null ? [] : [shown(band, r[k])]);
          const from = a[k], to = b[k], unit = band.unit === '%' ? ' %' : '°';
          const change = from === null || to === null ? null : shown(band, to) - shown(band, from);
          return (
            <tr key={k}>
              <td><i style={{ background: colourOf(band, i) }} />{t(band.name)}{side ? ` · ${sideName(side)}` : name ? ` · ${t(name)}` : ''}</td>
              <td>{valueOf(band, from)}</td><td>{valueOf(band, to)}</td>
              <td><b>{change === null ? '–' : `${change > 0 ? '+' : ''}${number(change, 1)}${unit}`}</b></td>
              <td>{values.length ? `${number(Math.min(...values), 1)}${unit}` : '–'}</td>
              <td>{values.length ? `${number(Math.max(...values), 1)}${unit}` : '–'}</td>
            </tr>
          );
        }))}</tbody>
      </table>
    </div>
  );
}
