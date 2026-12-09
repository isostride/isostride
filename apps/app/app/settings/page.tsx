'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useLocale, useOpenFolder } from '@/lib/client';
import { msg, number, t, toPace } from '@/lib/i18n';
import { AboutCard, DisplayCard, LanguageCard } from './DeviceCards';
import { METRICS_CHANGED, useMetrics, eager, useTabInView } from '@/components';
import { metricInfo, minSec } from '@/lib/kernel';

/** The folder, its import and the integrations: the first tab, loaded with it. */
const DataTab = eager(() => import('./DataTab').then((m) => m.DataTab));
/** The Gears tab: loaded when it opens, as the budget wants. */
const GearTags = eager(() => import('./GearTags').then((m) => m.GearTags), () => <div className="card muted small" style={{ padding: 18 }}>{t('Loading…')}</div>);
/** The thresholds of the models' checks: loaded with their tab. */
const ModelsCard = eager(() => import('./ModelsCard').then((m) => m.ModelsCard));
/** What the screens show (the figures of a run's head): loaded with their tab. */
const ScreensCard = eager(() => import('./ScreensCard').then((m) => m.ScreensCard), () => <div className="card muted small" style={{ padding: 18 }}>{t('Loading…')}</div>);
import { LogCallout, MeasuredSince } from '../measures/Measures';
import { DEFAULT_ZONES, VALUES_CHANGED, zoneMetricsOf, formatBoundaries, isLogZone, parseBoundaries, readSettings, writeSettings, zoneRanges, zoneTint, type SettingsFile, type ZoneMetric } from '@/lib/settings';

/** The values of the models (heart rates, thresholds, time constants): loaded with the Models tab. */
const PerformanceCard = eager(() => import('../performance/PerformanceCard').then((m) => m.PerformanceCard));

/** A value of a metric as the runner reads it: pace as m:ss in the units chosen, others as they are. */
const show = (m: ZoneMetric, v: number) => (m.pace ? minSec(toPace(v)) : number(v));

/** The zones a metric's boundaries give, as chips: Z1 … Zn with their ranges. */
function ZoneChips({ m, boundaries }: { m: ZoneMetric; boundaries: number[] }) {
  const ranges = zoneRanges(m.key, boundaries);
  return (
    <div className="zone-chips" aria-label={t('{metric} zones', { metric: t(m.title) })}>
      {ranges.map((r, i) => {
        const text = r.lo === null ? `< ${show(m, r.hi!)}` : r.hi === null ? `≥ ${show(m, r.lo)}` : `${show(m, r.lo)}–${show(m, r.hi)}`;
        // A pace zone reads from the slow end: "> 5:30" rather than "≥ 5:30".
        const paceText = m.pace ? (r.hi === null ? `> ${show(m, r.lo!)}` : r.lo === null ? `≤ ${show(m, r.hi)}` : `${show(m, r.hi)}–${show(m, r.lo)}`) : text;
        return (
          <span key={i} className="zone-chip" style={{ background: zoneTint(i, ranges.length, 30) }}>
            <b>Z{i + 1}</b> {paceText}
          </span>
        );
      })}
    </div>
  );
}

/**
 * The Settings tabs (requirement "Settings in tabs"), kept in the link (tab=models, metrics, gears, tags,
 * language, display, about; Data first, the folder's screen once under the logo: "menu data pod logiem
 * jest bezsensu .. przesun je cale pod settings ... jako pierwzza zakladka"; About a tab of its own:
 * "about to osobny tab"): the zones inside Metrics, as zones are of a metric; the charts inside
 * Display ("metrics (w srodku zones) ... gears ... tags ... displays (w srodku charts) i models").
 */
type Tab = 'data' | 'metrics' | 'screens' | 'gears' | 'tags' | 'display' | 'language' | 'models' | 'about';
const TABS: [Tab, string][] = [['data', 'Data'], ['models', 'Models'], ['metrics', 'Metrics'], ['gears', 'Gears'], ['tags', 'Tags'], ['screens', 'Screens'], ['display', 'Look & feel'], ['language', 'Language & region'], ['about', 'About']];
/** A tab's name in the language in use (TABS keeps the English as plain text: the test of the links reads it there). */
const tabName = (tab: Tab): string => ({ data: t('Data'), models: t('Models'), metrics: t('Metrics'), screens: t('Screens'), gears: t('Gears'), tags: t('Tags'), display: t('Look & feel'), language: t('Language & region'), about: t('About') })[tab];
/** The tabs of links made before (tab=zones, gear, charts): the tab that holds them now. */
const MOVED: Record<string, Tab> = { zones: 'metrics', gear: 'gears', charts: 'screens' };
/** The tab of /settings with no tab named: the first. */
const FIRST: Tab = TABS[0][0];

export default function SettingsPageWrapper() {
  // Drawn again in the language chosen in Display, at once, the tab shown kept (requirement "Language chosen").
  useLocale();
  return <Suspense fallback={<div className="page wide-page"><div className="page-head"><h1>{t('Settings')}</h1></div></div>}><SettingsPage /></Suspense>;
}

/** Settings: the data folder, the models, the zones of the metrics, the gear, the tags and the display, one tab at a time. */
function SettingsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const tabParam = params.get('tab');
  const asked = tabParam ? MOVED[tabParam] ?? tabParam : null;
  const tab: Tab = TABS.some(([key]) => key === asked) ? (asked as Tab) : FIRST;
  // The workouts left Settings for a screen of their own (the runner's "treningi wynies na menu boczne"): an old link goes there.
  useEffect(() => {
    if (tabParam !== 'workouts') return;
    const w = params.get('workout');
    router.replace(`/workouts${w ? `?workout=${encodeURIComponent(w)}` : ''}`);
  }, [tabParam, params, router]);
  const tabsRow = useTabInView(tab);
  const [performanceDrawn, setPerformanceDrawn] = useState(false);
  const onPerformanceDrawn = useCallback(() => setPerformanceDrawn(true), []);
  const setTab = (next: Tab) => {
    const q = new URLSearchParams(params.toString());
    // A tab's page (Screens' view=) belongs to it alone.
    q.delete('view');
    if (next === FIRST) q.delete('tab'); else q.set('tab', next);
    router.replace(`/settings${q.toString() ? `?${q.toString()}` : ''}`);
  };
  return (
    <div className="page wide-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Your settings, kept in your data folder')}</div>
          <h1>{t('Settings')}</h1>
        </div>
        <span className="spacer" />
        <Link className="btn" href="/setup" title={t('The runs, your heart rate, the zones and the load model, step by step')}>{t('Setup wizard')}</Link>
      </div>
      <div ref={tabsRow} className="tabs page-tabs" role="tablist" aria-label={t('Settings sections')}>
        {TABS.map(([key]) => (
          <button key={key} type="button" role="tab" id={`tab-${key}`} aria-controls={tab === key ? `panel-${key}` : undefined} aria-selected={tab === key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{tabName(key)}</button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'data' && <DataTab />}
        {tab === 'metrics' && <MetricsCard />}
        {tab === 'screens' && <ScreensCard />}
        {tab === 'gears' && <GearTags part="gear" />}
        {tab === 'tags' && <GearTags part="tags" />}
        {/* The thresholds' card below the load model's once that is drawn, so it is not pushed down (layout shift 0). */}
        {tab === 'models' && <section className="models-tab" aria-label={t('Models')}><PerformanceCard onReady={onPerformanceDrawn} />{performanceDrawn && <ModelsCard />}</section>}
        {tab === 'display' && <DisplayCard />}
        {tab === 'language' && <LanguageCard />}
        {tab === 'about' && <AboutCard />}
      </div>
    </div>
  );
}

/** The words of a metric's direction. */
const WORDS = { higher: msg('Higher is better'), lower: msg('Lower is better'), neutral: msg('Neither (up or down)') } as const;

/**
 * The folder's metrics in one table ("settings metrics - polacz obie tabele nie che tam 2-och"), kept
 * in user/settings.json: for each, its zones (coloured on the run chart; saved with Save) and which way
 * is better (requirement "Metric direction set by the runner": the app's own for the metrics it knows,
 * none for the others until the runner sets it; saved at once). Verdicts word a change as better or
 * worse only in a direction known or set. Only the zones the same at any fitness are typed here (cadence,
 * the running form); those that change with it (heart rate, pace, power: LOG_ZONE_METRICS) are
 * measurements in the Log, shown here as they are today with a link there.
 */
function MetricsCard() {
  const { folder } = useOpenFolder();
  // Every metric of the folder's runs (requirement "Every metric offered everywhere").
  const { catalog, blockKeys, ready } = useMetrics();
  const ALL = zoneMetricsOf(catalog);
  /** the metrics whose zones are typed here */
  const ZONE_METRICS = ALL.filter((m) => !isLogZone(m.key));
  /** the rows: the metrics with zones in their order, then those compared only */
  const rows = [...ALL.map((m) => m.key), ...blockKeys.filter((k) => !ALL.some((m) => m.key === k))];
  /** by metric: its boundaries as typed */
  const [texts, setTexts] = useState<Record<string, string>>({});
  /** the state of the saving, as a key shown with t() */
  const [status, setStatus] = useState<string | null>(null);
  /** no settings saved yet: the default zones apply */
  const [defaults, setDefaults] = useState(false);
  /** which way is better, as chosen and not saved yet */
  const [dirs, setDirs] = useState<Record<string, 'higher' | 'lower'>>({});
  /** what is saved, to tell a change not saved yet (only then are there Save and Cancel) and to go back to */
  const [base, setBase] = useState<{ texts: Record<string, string>; dirs: Record<string, 'higher' | 'lower'> } | null>(null);
  /** the settings as read: the zones of the Log's metrics today */
  const [settings, setSettings] = useState<SettingsFile | null>(null);
  /** a change in the Log, or of the model: read again */
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const again = () => setVersion((v) => v + 1);
    window.addEventListener(VALUES_CHANGED, again);
    return () => window.removeEventListener(VALUES_CHANGED, again);
  }, []);

  const textsOf = (s: SettingsFile) => Object.fromEntries(Object.entries(s.zones).filter(([k]) => !isLogZone(k)).map(([k, b]) => [k, formatBoundaries(k, b)]));
  // Filled once the settings and the folder's metrics are both read, and drawn only then, whole: its
  // note on the defaults, its rows and its Save do not come one after the other (layout shift 0).
  useEffect(() => {
    if (!ready) return;
    readSettings(folder).then((s) => {
      const typed = textsOf(s);
      const d = { ...(s.directions ?? {}) } as Record<string, 'higher' | 'lower'>;
      setTexts(typed); setDirs(d); setBase({ texts: typed, dirs: d }); setDefaults(!!s.defaults); setSettings(s);
    });
  }, [folder, ready, version]);
  const zonesKey = (z: Record<string, string>) => JSON.stringify(ZONE_METRICS.map((x) => (z[x.key] ?? '').trim()));
  const dirsOf = (d: Record<string, string>) => JSON.stringify(Object.entries(d).sort());
  const zonesTouched = base !== null && zonesKey(texts) !== zonesKey(base.texts);
  const dirty = base !== null && (zonesTouched || dirsOf(dirs) !== dirsOf(base.dirs));
  /** the changes not saved left: the table as saved */
  const discard = () => { if (base) { setTexts(base.texts); setDirs(base.dirs); setStatus(null); } };

  const parsed = Object.fromEntries(ZONE_METRICS.map((m) => [m.key, parseBoundaries(m.key, texts[m.key] ?? '')]));
  const invalid = ZONE_METRICS.filter((m) => parsed[m.key] === null);
  const edit = (key: string, text: string) => { setTexts((z) => ({ ...z, [key]: text })); setStatus(null); };
  const save = async () => {
    if (invalid.length) return;
    const before = await readSettings(folder);
    // The zones of metrics this folder does not hold stay as they were; those of the Log as they are today
    // (the defaults included, once the runner saves their own).
    const kept = Object.fromEntries(Object.entries(before.zones).filter(([k]) => !before.defaults || isLogZone(k)));
    // The default zones, untouched, are not saved as the runner's own with a direction alone (the checks of
    // the models then took them for set).
    const leaveDefaults = !!before.defaults && !zonesTouched;
    const zones = leaveDefaults ? undefined : { ...kept, ...(parsed as Record<string, number[]>) };
    await writeSettings(folder, { schemaVersion: 1, ...(zones ? { zones } : {}), performance: before.performance, directions: dirs });
    if (!leaveDefaults) setDefaults(false);
    const directionsChanged = base !== null && dirsOf(dirs) !== dirsOf(base.dirs);
    const after = await readSettings(folder);
    const typed = textsOf(after);
    setSettings(after); setTexts(typed); setBase({ texts: typed, dirs });
    if (directionsChanged) window.dispatchEvent(new Event(METRICS_CHANGED));
    if (zonesTouched) window.dispatchEvent(new Event(VALUES_CHANGED));
    setStatus(msg('Saved'));
  };
  /** Which way is better chosen: kept with the zones until Save. */
  const choose = (key: string, choice: 'app' | 'higher' | 'lower') => {
    setDirs((d) => { const next = { ...d }; if (choice === 'app') delete next[key]; else next[key] = choice; return next; });
    setStatus(null);
  };
  const fillDefaults = () => {
    setTexts((z) => ({ ...z, ...Object.fromEntries(Object.entries(DEFAULT_ZONES).filter(([k]) => !isLogZone(k)).map(([k, b]) => [k, formatBoundaries(k, b)])) }));
    setStatus(null);
  };

  if (base === null || settings === null) return null;
  return (
    <section className="card settings-zones" aria-label={t('Metrics')}>
      <div className="settings-head">
        <div>
          <h2>{t('Metrics')}</h2>
          <p className="muted small">{t('Every metric your files hold, with its unit as the file gives it. Its zones: the boundaries between them, separated by commas, Z1 the easiest; the ')}<Link href="/">{t('run chart')}</Link>{t(' colours them. Which way is better: Compare words a change as better or worse only where this is known; otherwise it says only higher or lower.')}</p>
        </div>
        <span className="spacer" />
        {status && <span className="muted small" role="status">{t(status)}</span>}
        <button className="btn" onClick={fillDefaults}>{t('Default zones')}</button>
        {dirty && <button className="btn" onClick={discard}>{t('Cancel')}</button>}
        {dirty && <button className="btn primary" disabled={invalid.length > 0} onClick={save}>{t('Save')}</button>}
      </div>
      <LogCallout text={t('Heart rate, pace, power, effort pace and efficiency zones change with fitness: each is a measurement holding from its day, every run coloured by the zones of its own day. Shown here as they are today.')} />
      {defaults && <div className="zone-defaults small">{t('These are the default zones, for trying the app: common cadence and running form zones. Change them to yours and save.')}</div>}
      <div className="zone-rows">
        <div className="zone-row zone-head muted small" aria-hidden="true"><span>{t('Metric')}</span><span>{t('Zones')}</span><span /><span>{t('Which way is better')}</span></div>
        {rows.map((key) => {
          const info = metricInfo(key, catalog);
          const m = ALL.find((z) => z.key === key);
          const own = info.direction;
          const direction = blockKeys.includes(key) && (
            <select className="select small" aria-label={t('Which way is better for {metric}', { metric: t(info.name) })} value={dirs[key] ?? 'app'} onChange={(e) => choose(key, e.target.value as 'app' | 'higher' | 'lower')}>
              <option value="app">{own === 'neutral' ? t('Not set: up or down') : t('As the app has it: {direction}', { direction: t(WORDS[own]).toLowerCase() })}</option>
              <option value="higher">{t(WORDS.higher)}</option>
              <option value="lower">{t(WORDS.lower)}</option>
            </select>
          );
          const name = <>{t(info.name)}{info.unit ? <span className="muted"> · {t(info.unit)}</span> : null}{info.origin === 'developer' ? <span className="chip small">{t('app field')}</span> : null}</>;
          if (!m) return (
            <div key={key} className="zone-row">
              <span className="zone-name">{name}</span>
              <span className="muted small">{t('No zones')}</span>
              <span />
              <div className="zone-direction">{direction}</div>
            </div>
          );
          if (isLogZone(m.key)) {
            // Zones that change with fitness: as they are today, set in the Log.
            const now = settings.zones[m.key] ?? [];
            return (
              <div key={m.key} className="zone-row">
                <span className="zone-name">{name}</span>
                <MeasuredSince settings={settings} kind="zones" metric={m.key} catalog={catalog} />
                <div className="zone-out">{now.length ? <ZoneChips m={m} boundaries={now} /> : <span className="muted small">{t('No zones')}</span>}</div>
                <div className="zone-direction">{direction}</div>
              </div>
            );
          }
          const b = parsed[m.key];
          return (
            <div key={m.key} className="zone-row">
              <label className="zone-name" htmlFor={`z-${m.key}`}>{name}</label>
              <div className="zone-edit">
                <input id={`z-${m.key}`} className="input" value={texts[m.key] ?? ''} aria-invalid={b === null}
                  placeholder={m.pace ? t('e.g. 6:00, 5:20, 4:50, 4:20') : t('no zones')} onChange={(e) => edit(m.key, e.target.value)} />
              </div>
              <div className="zone-out">
                {b === null ? <span className="zone-err small">{m.pace ? t('Write each boundary as m:ss, e.g. 5:30.') : t('Write each boundary as a number.')}</span>
                  : b.length ? <ZoneChips m={m} boundaries={b} /> : <span className="muted small">{t('No zones')}</span>}
              </div>
              <div className="zone-direction">{direction}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
