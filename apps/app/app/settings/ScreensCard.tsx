'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useOpenFolder } from '@/lib/client';
import { OverTimeCard, RunChartCard } from './DeviceCards';
import { msg, t } from '@/lib/i18n';
import { DEFAULT_RUN_FIGURES, RUN_FIGURES, SCREENS_CHANGED, readScreens, writeScreens, type FigureInfo, type ScreensFile } from '@/lib/settings';

/**
 * Settings, Screens (the runner's "w settings chce zakladke screens .... i w niej kategoria run w ktorej bede
 * mogl configurowac co ma byc wyswietlane", 1 Dec 2026): what each screen shows. Run: the figures of its
 * statistics, of the whole run or of the selection ("chce aby wszystko bylo na dole"), each on or off and in
 * their order, saved at once in the data folder. A figure that is a metric of a segment says it is compared on
 * the Compare screen; one of the whole run or of a selection only says so.
 */
/**
 * The screens, a page each (the runner's "podziel teraz screens na podstrony"): a small switch at the left, as the
 * views of a group of Performance ("Views inside the card"), not a second row of tabs; the one shown in the link (view=).
 */
const SCREENS = [['run', msg('Run')], ['compare', msg('Compare')]] as const;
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
    readScreens(folder).then(setFile).catch(() => setFile({ run: [...DEFAULT_RUN_FIGURES] }));
  }, [folder]);
  if (!file) return <section className="card display-card muted small" style={{ padding: 18 }}>{t('Loading…')}</section>;
  const save = (next: ScreensFile) => {
    setFile(next);
    writeScreens(folder, next).then(() => window.dispatchEvent(new Event(SCREENS_CHANGED))).catch(() => undefined);
  };
  return (
    <section className="screens-tab" aria-label={t('Screens')}>
      <div className="segmented screens-switch" role="radiogroup" aria-label={t('Screens')}>
        {SCREENS.map(([k, name]) => <button key={k} type="button" role="radio" aria-checked={screen === k} className={screen === k ? 'on' : ''} onClick={() => show(k)}>{t(name)}</button>)}
      </div>
      {/* Run: its statistics and its chart (moved from Look & feel); Compare: its Over time charts. */}
      {screen === 'run' && <>
        <FigureList id="run" title={t('Statistics')} about={t('The figures under the chart of a run: of the whole run, or of the part selected. Kept in your data folder; a run shown follows a change at once.')}
          all={RUN_FIGURES} defaults={DEFAULT_RUN_FIGURES} shown={file.run} onChange={(run) => save({ run })} />
        <RunChartCard />
      </>}
      {screen === 'compare' && <OverTimeCard />}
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
      {f.metric && <span className="figure-badge compared" title={t('A metric of every segment: compared on the Compare screen (Trends, Efforts, A/B)')}>{t('comparable')}</span>}
      {f.only && <span className="figure-badge">{f.only === 'run' ? t('whole run only') : t('selection only')}</span>}
    </>
  );
}

/**
 * A list of figures to show, in two columns (the runner's "popracuj nad aspektem wizualnym settings->screens"): those shown,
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
