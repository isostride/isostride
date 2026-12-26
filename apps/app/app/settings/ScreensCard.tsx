'use client';

import { useEffect, useState } from 'react';
import { useMetrics } from '@/components';
import { binWidthOf } from '@isostride/core/compare';
import { useRouter, useSearchParams } from 'next/navigation';
import { useOpenFolder } from '@/lib/client';
import { OverTimeCard, RunChartCard } from './DeviceCards';
import { distanceUnit, fromPace, msg, number, t, toPace } from '@isostride/core/i18n';
import { DEFAULT_BINS, DEFAULT_HEAT, DEFAULT_LOG, DEFAULT_RUN_FIGURES, HEAT_SCALES, RUN_FIGURES, SCREENS_CHANGED, readScreens, readSettings, changeScreens, type FigureInfo, type HeatScale, type LogShown, type ScreensFile } from '@isostride/core/settings';

/**
 * Settings, Screens (a Screens tab with a Run category where the runner sets what is shown): what each screen
 * shows. Run: the figures of its statistics, of the whole run or of the selection (all of them at the bottom),
 * each on or off and in
 * their order, saved at once in the data folder. A figure that is a metric of a segment says it is compared on
 * the Compare screen; one of the whole run or of a selection only says so.
 */
/**
 * The screens, a page each (Screens split into sub-pages): a small switch at the left, as the
 * views of a group of Performance ("Views inside the card"), not a second row of tabs; the one shown in the link (view=).
 */
const SCREENS = [['log', msg('Log')], ['run', msg('Run')], ['compare', msg('Comparisons')]] as const;
type Screen = (typeof SCREENS)[number][0];

export function ScreensCard() {
  const { folder } = useOpenFolder();
  const params = useSearchParams();
  const router = useRouter();
  const screen: Screen = SCREENS.find(([k]) => k === params.get('view'))?.[0] ?? 'run';
  const show = (next: Screen) => {
    const q = new URLSearchParams(params.toString());
    if (next === 'run') q.delete('view'); else q.set('view', next);
    router.replace(`/settings?${q.toString()}`);
  };
  const [file, setFile] = useState<ScreensFile | null>(null);
  useEffect(() => {
    readScreens(folder).then(setFile).catch(() => setFile({ run: [...DEFAULT_RUN_FIGURES], bins: { ...DEFAULT_BINS }, heat: { ...DEFAULT_HEAT }, log: { ...DEFAULT_LOG } }));
  }, [folder]);
  if (!file) return <section className="card display-card muted small" style={{ padding: 18 }}>{t('Loading…')}</section>;
  const save = (next: ScreensFile) => {
    setFile(next);
    changeScreens(folder, file, next).then(() => window.dispatchEvent(new Event(SCREENS_CHANGED))).catch(() => undefined);
  };
  return (
    <section className="screens-tab" aria-label={t('Screens')}>
      <div className="segmented screens-switch" role="radiogroup" aria-label={t('Screens')}>
        {SCREENS.map(([k, name]) => <button key={k} type="button" role="radio" aria-checked={screen === k} className={screen === k ? 'on' : ''} onClick={() => show(k)}>{t(name)}</button>)}
      </div>
      {/* Log: what its calendar shows (moved from the Log's head); Run: its statistics and its chart (moved from Look & feel); Compare: its Over time charts. */}
      {screen === 'log' && <LogCard log={file.log} onChange={(log) => save({ ...file, log })} />}
      {screen === 'run' && <>
        <FigureList id="run" title={t('Statistics')} about={t('The figures under the chart of a run: of the whole run, or of the part selected. Kept in your data folder; a run shown follows a change at once.')}
          all={RUN_FIGURES} defaults={DEFAULT_RUN_FIGURES} shown={file.run} onChange={(run) => save({ ...file, run })} />
        <RunChartCard />
      </>}
      {screen === 'compare' && <>
        <OverTimeCard />
        <BinsCard bins={file.bins} onChange={(bins) => save({ ...file, bins })} />
        <HeatCard heat={file.heat} onChange={(heat) => save({ ...file, heat })} />
      </>}
    </section>
  );
}

/**
 * The Log: what its calendar shows beside the runs, the measurements, the planned workouts and the videos (the switches moved here
 * from the Log's head, as the runner asked). Kept in the data folder; the Log follows a change at once.
 */
function LogCard({ log, onChange }: { log: LogShown; onChange: (next: LogShown) => void }) {
  return (
    <section className="card display-card" aria-label={t('Calendar')}>
      <div className="settings-head"><div><h2>{t('Calendar')}</h2><p className="muted small">{t('What the calendar of the Log shows beside your runs. Kept in your data folder; the Log follows a change at once.')}</p></div></div>
      <div className="display-row">
        <label htmlFor="log-measurements">
          <div className="display-name">{t('Measurements and notes')}</div>
          <div className="muted small">{t('Your measurements on their days (weight, resting heart rate, threshold and the rest) and your notes of days.')}</div>
        </label>
        <input id="log-measurements" type="checkbox" className="switch" checked={log.measurements} onChange={(e) => onChange({ ...log, measurements: e.target.checked })} />
      </div>
      <div className="display-row">
        <label htmlFor="log-plan">
          <div className="display-name">{t('Plan')}</div>
          <div className="muted small">{t('The planned workouts on their days, each done one joined to its run, and the plan of each week beside its totals.')}</div>
        </label>
        <input id="log-plan" type="checkbox" className="switch" checked={log.plan} onChange={(e) => onChange({ ...log, plan: e.target.checked })} />
      </div>
      <div className="display-row">
        <label htmlFor="log-videos">
          <div className="display-name">{t('Videos')}</div>
          <div className="muted small">{t('The videos you analysed on the Motion screen, on the days they were recorded, with their scores.')}</div>
        </label>
        <input id="log-videos" type="checkbox" className="switch" checked={log.videos} onChange={(e) => onChange({ ...log, videos: e.target.checked })} />
      </div>
    </section>
  );
}

/** A small stroked glyph of a button of the list (24-unit grid). */
function Glyph({ d }: { d: string }) {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
const UP = 'M6 15l6-6 6 6';
const DOWN = 'M6 9l6 6 6-6';
const REMOVE = 'M6 6l12 12M18 6L6 18';
const ADD = 'M12 5v14M5 12h14';

/** What a figure is: compared on the Compare screen, and of the whole run or of a selection only. */
function Badges<K extends string>({ f }: { f: FigureInfo<K> }) {
  return (
    <>
      {f.metric && <span className="figure-badge compared" title={t('A metric of every segment: compared on the Comparisons screen (Trends, Efforts, A/B)')}>{t('comparable')}</span>}
      {f.only && <span className="figure-badge">{f.only === 'run' ? t('whole run only') : t('selection only')}</span>}
    </>
  );
}

/**
 * A list of figures to show, in two columns (the look of Settings, Screens reworked): those shown,
 * numbered in their order, each moved up or down or taken off; those not shown, each added at the end with +. Default brings
 * back the app's.
 */
function FigureList<K extends string>({ id, title, about, all, defaults, shown, onChange }: { id: string; title: string; about: string; all: readonly FigureInfo<K>[]; defaults: readonly K[]; shown: K[]; onChange: (next: K[]) => void }) {
  const hidden = all.filter((f) => !shown.includes(f.key));
  const info = (k: K) => all.find((x) => x.key === k)!;
  const named = (f: FigureInfo<K>) => { const n = t(f.name); return n.charAt(0).toUpperCase() + n.slice(1); };
  const move = (k: K, by: -1 | 1) => {
    const i = shown.indexOf(k);
    const j = i + by;
    if (i < 0 || j < 0 || j >= shown.length) return;
    const next = [...shown];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const same = shown.length === defaults.length && shown.every((k, i) => k === defaults[i]);
  return (
    <section className="card screens-card" aria-label={title} data-screen={id}>
      <div className="settings-head">
        <div>
          <h2>{title}</h2>
          <p className="muted small">{about}</p>
        </div>
        <span className="spacer" />
        <button type="button" className="btn sm" disabled={same} onClick={() => onChange([...defaults])}>{t('Default')}</button>
      </div>
      <div className="figure-columns">
        <div className="figure-column">
          <h3>{t('Shown')} <span className="muted tnum">{shown.length}</span></h3>
          {shown.length === 0 && <p className="muted small figure-empty">{t('Nothing shown: add a figure from the list beside.')}</p>}
          <ol className="figure-list">
            {shown.map((k, i) => {
              const f = info(k);
              const name = named(f);
              return (
                <li key={k} className="figure-row" data-figure={k}>
                  <span className="figure-no tnum" aria-hidden="true">{i + 1}</span>
                  <span className="figure-name">{name}</span>
                  <Badges f={f} />
                  <span className="figure-tools">
                    <button type="button" className="icon-btn" aria-label={t('Move {figure} up', { figure: name })} title={t('Up')} disabled={i === 0} onClick={() => move(k, -1)}><Glyph d={UP} /></button>
                    <button type="button" className="icon-btn" aria-label={t('Move {figure} down', { figure: name })} title={t('Down')} disabled={i === shown.length - 1} onClick={() => move(k, 1)}><Glyph d={DOWN} /></button>
                    <button type="button" className="icon-btn remove" aria-label={t('Hide {figure}', { figure: name })} title={t('Hide')} onClick={() => onChange(shown.filter((x) => x !== k))}><Glyph d={REMOVE} /></button>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="figure-column available">
          <h3>{t('Available')} <span className="muted tnum">{hidden.length}</span></h3>
          {hidden.length === 0 && <p className="muted small figure-empty">{t('Every figure is shown.')}</p>}
          <ul className="figure-list">
            {hidden.map((f) => {
              const name = named(f);
              return (
                <li key={f.key} className="figure-row" data-figure={f.key}>
                  <button type="button" className="icon-btn add" aria-label={t('Show {figure}', { figure: name })} title={t('Show')} onClick={() => onChange([...shown, f.key])}><Glyph d={ADD} /></button>
                  <span className="figure-name">{name}</span>
                  <Badges f={f} />
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}

/**
 * The resolution of Compare's distributions, a metric's width of a bin (set in Settings, after bins such as one beat of
 * heart rate or one watt of power): each metric of the segments its width in its unit (a pace seconds per km or mile); left empty,
 * Auto, an eighth of its zones' typical width, the value it comes to shown greyed. Kept in the data folder with the screens.
 */
function BinsCard({ bins, onChange }: { bins: Record<string, number>; onChange: (next: Record<string, number>) => void }) {
  const { blockKeys, view } = useMetrics();
  const { folder } = useOpenFolder();
  const [zones, setZones] = useState<Record<string, number[]>>({});
  useEffect(() => { readSettings(folder).then((s) => setZones(s.zones)).catch(() => undefined); }, [folder]);
  const same = Object.keys(bins).length === Object.keys(DEFAULT_BINS).length && Object.entries(DEFAULT_BINS).every(([k, v]) => bins[k] === v);
  return (
    <section className="card display-card" aria-label={t('Distribution')}>
      <div className="settings-head">
        <div>
          <h2>{t('Distribution')}</h2>
          <p className="muted small">{t('The width of a bin of each metric in the Distribution of Comparisons, when its resolution is Auto. Left empty, an eighth of the metric’s zones. Kept in your data folder.')}</p>
        </div>
        <span className="spacer" />
        <button type="button" className="btn sm" disabled={same} onClick={() => onChange({ ...DEFAULT_BINS })}>{t('Default')}</button>
      </div>
      <div className="bins-grid">
        {blockKeys.map((k) => {
          const v = view(k);
          const pace = !!v.invert;
          const auto = binWidthOf(zones[k], v.minSpan, v.steps);
          const shown = (w: number) => number(pace ? toPace(w) : w, pace ? 0 : 2).replace(/([.,]\d*?)0+$/, '$1').replace(/[.,]$/, '');
          const set = (text: string) => {
            const next = { ...bins };
            const n = Number(text.trim().replace(',', '.'));
            if (!text.trim()) delete next[k];
            else if (Number.isFinite(n) && n > 0) next[k] = pace ? fromPace(n) : n;
            else return;
            onChange(next);
          };
          return <BinRow key={`${k}:${bins[k] ?? ''}`} id={`bin-${k}`} name={v.name} unit={pace ? `s/${distanceUnit()}` : v.unit} value={bins[k] !== undefined ? shown(bins[k]) : ''} auto={auto !== undefined ? shown(auto) : null} onSet={set} />;
        })}
      </div>
    </section>
  );
}

/** A metric's width of a bin: typed, kept on leaving the field or on Enter; empty, Auto. */
function BinRow({ id, name, unit, value, auto, onSet }: { id: string; name: string; unit: string; value: string; auto: string | null; onSet: (text: string) => void }) {
  const [draft, setDraft] = useState(value);
  const commit = () => { if (draft !== value) onSet(draft); };
  return (
    <div className="bin-row" data-metric={id.slice(4)}>
      <label htmlFor={id} className="bin-name">{name}</label>
      <span className="bin-input">
        <input id={id} className="input tnum" inputMode="decimal" value={draft} placeholder={auto !== null ? t('Auto · {value}', { value: auto }) : t('Auto')}
          onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setDraft(value); }} />
        <span className="muted small">{unit}</span>
      </span>
    </div>
  );
}

/** A colour as the colour field takes it: a token read from the theme, a colour as it is. */
function hexOf(c: string): string {
  const read = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const token = /^var\((--[\w-]+)\)$/.exec(c);
  const v = token ? read(token[1]) : c;
  // A token not a plain colour (a mix): the main colour, the field's start.
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v : read('--accent');
}

/**
 * The two colours of Compare's heatmap (a scale of two colours, set in Settings): a scale of
 * the theme's (following light and dark), or the runner's own two, the cells between mixed by how many points they hold.
 */
function HeatCard({ heat, onChange }: { heat: HeatScale; onChange: (next: HeatScale) => void }) {
  const preset = HEAT_SCALES.find((s) => s.scale.low === heat.low && s.scale.high === heat.high);
  return (
    <section className="card display-card" aria-label={t('Heatmap')}>
      <div className="settings-head">
        <div>
          <h2>{t('Heatmap')}</h2>
          <p className="muted small">{t('The two colours of the heatmap of the Distribution of Comparisons (a second metric on its y axis): the cells of the fewest efforts in the first, of the most in the second, those between mixed. Kept in your data folder.')}</p>
        </div>
        <span className="spacer" />
        <button type="button" className="btn sm" disabled={heat.low === DEFAULT_HEAT.low && heat.high === DEFAULT_HEAT.high} onClick={() => onChange({ ...DEFAULT_HEAT })}>{t('Default')}</button>
      </div>
      <div className="heat-scales" role="radiogroup" aria-label={t('Heatmap colours')}>
        {HEAT_SCALES.map((s) => (
          <button key={s.key} type="button" role="radio" aria-checked={preset?.key === s.key} className={`heat-scale ${preset?.key === s.key ? 'on' : ''}`} onClick={() => onChange({ ...s.scale })}>
            <i className="heat-swatch" style={{ background: `linear-gradient(90deg, ${s.scale.low}, ${s.scale.high})` }} aria-hidden="true" />
            <span>{t(s.name)}</span>
          </button>
        ))}
        <span className={`heat-scale own ${preset ? '' : 'on'}`}>
          <i className="heat-swatch" style={{ background: `linear-gradient(90deg, ${heat.low}, ${heat.high})` }} aria-hidden="true" />
          <span>{t('Your own')}</span>
          <input type="color" aria-label={t('Colour of the fewest')} value={hexOf(heat.low)} onChange={(e) => onChange({ ...heat, low: e.target.value })} />
          <input type="color" aria-label={t('Colour of the most')} value={hexOf(heat.high)} onChange={(e) => onChange({ ...heat, high: e.target.value })} />
        </span>
      </div>
    </section>
  );
}
