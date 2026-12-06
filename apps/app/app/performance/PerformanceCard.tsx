'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { runInWorker, useOpenFolder } from '@/lib/client';
import { PATHS, readJson } from '@/lib/fs';
import { paceUnit, t, toPace } from '@/lib/i18n';
import type { RunsIndex } from '@/lib/kernel';
import { autoMaxHr, criticalByRun, type LoadSummary } from '@/lib/load';
import { DEFAULT_PERFORMANCE, PERFORMANCE_RANGES, VALUES_CHANGED, invalidPerformance, parsePerformance, readSettings, writeSettings, type MeasureKind, type PerformanceSettings, type SettingsFile } from '@/lib/settings';
import { LogCallout, MeasuredSince } from '../measures/Measures';
import { CurveModelChoice, LoadModelChoice } from './LoadModelPicker';
import { minSec } from '@/lib/kernel';

/** A pace kept in s/km as m:ss in the units chosen (requirement "Units chosen"), and read back from them. */
const mmss = (s: number) => minSec(toPace(s));
const range = (k: keyof typeof PERFORMANCE_RANGES) => `${PERFORMANCE_RANGES[k][0]}–${PERFORMANCE_RANGES[k][1]}`;
const parseNum = (t: string): number | null | undefined => (t.trim() === '' ? null : Number.isFinite(Number(t)) ? Number(t) : undefined);

/**
 * The performance model in Settings › Models (requirement "Load model chosen by the runner"; the
 * runner's "ok wybor modelu chce w settings"): how the load of a run is counted, each choice saying
 * what it needs and how much of it the runs have, and the values the models rest on, each saying which
 * load model uses it: the time constants of fitness and fatigue, typed here; the heart rates and the
 * thresholds of rTSS and Power TSS, measurements of the runner that change with fitness ("w modelu w
 * settings jest ciagle tetno spoczynkowe i maksymalne ... to tez powinien byc pomiar"), shown as they
 * are today and set in the Log, each holding from its day. Saved into user/settings.json, saving
 * recomputes every run's load and the context in the Processing Worker.
 */
export function PerformanceCard({ onSaved, onReady }: { onSaved?: () => void; onReady?: () => void } = {}) {
  const { folder, handle } = useOpenFolder();
  const [p, setP] = useState<PerformanceSettings>(DEFAULT_PERFORMANCE);
  /** the settings as read: since when each measurement holds */
  const [settings, setSettings] = useState<SettingsFile | null>(null);
  const [texts, setTexts] = useState({ fitnessDays: '', fatigueDays: '' });
  /** the thresholds unfolded by the runner: they stay so through a save */
  const [unfolded, setUnfolded] = useState(false);
  const [auto, setAuto] = useState<{ maxHr: number | null; pace: number | null; power: number | null }>({ maxHr: null, pace: null, power: null });
  /** the runs and their summaries: how much of what each load model needs they have */
  const [have, setHave] = useState<{ runs: RunsIndex['runs']; sums: Record<string, LoadSummary>; cs: number | null; defaultZones: boolean }>({ runs: [], sums: {}, cs: null, defaultZones: true });
  const [status, setStatus] = useState<string | null>(null);
  /** what is saved, to tell a change not saved yet: only then is there a Save */
  const [saved, setSaved] = useState('');
  /** raised by a change in the Log's measurements: read again */
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const again = () => setVersion((v) => v + 1);
    window.addEventListener(VALUES_CHANGED, again);
    return () => window.removeEventListener(VALUES_CHANGED, again);
  }, []);
  /** the settings and what "auto" stands for both read: drawn whole only then (layout shift 0) */
  const [read, setRead] = useState({ settings: false, auto: false });
  const ready = read.settings && read.auto;
  useEffect(() => { if (ready) onReady?.(); }, [ready, onReady]);

  useEffect(() => {
    readSettings(folder).then((s) => {
      setHave((h) => ({ ...h, defaultZones: !!s.defaults }));
      setSettings(s);
      const q = s.performance;
      setP(q);
      const typed = { fitnessDays: String(q.fitnessDays), fatigueDays: String(q.fatigueDays) };
      setTexts(typed);
      setSaved(JSON.stringify({ t: typed, load: q.load, curve: q.curve, sex: q.sex }));
      setRead((r) => ({ ...r, settings: true }));
    });
    // What "auto" stands for now: the maximum heart rate of the runs, the critical speed and power of the last 90 days.
    (async () => {
      const [index, file] = await Promise.all([readJson<RunsIndex>(folder, PATHS.runsIndex), readJson<{ runs: Record<string, LoadSummary> }>(folder, PATHS.loadSummaries)]);
      const rows = index?.runs ?? [];
      const sums = file?.runs ?? {};
      const last = [...rows].filter((r) => sums[r.id]).sort((a, b) => a.startTime.localeCompare(b.startTime)).pop();
      const cs = last ? criticalByRun(rows, sums, 'speed')[last.id] : null;
      const cp = last ? criticalByRun(rows, sums, 'power')[last.id] : null;
      setAuto({ maxHr: autoMaxHr(Object.values(sums)), pace: cs ? 1000 / cs : null, power: cp ?? null });
      setHave((h) => ({ ...h, runs: rows, sums, cs: cs ?? null }));
      setRead((r) => ({ ...r, auto: true }));
    })().catch(() => setRead((r) => ({ ...r, auto: true })));
  }, [folder, version]);

  const values = { fitnessDays: parseNum(texts.fitnessDays), fatigueDays: parseNum(texts.fatigueDays) };
  const unread = (Object.entries(values) as [keyof typeof values, number | null | undefined][]).filter(([, v]) => v === undefined || v === null).map(([k]) => k);
  // Out of its range, or against another value: said and not saved (it was replaced by the default in silence, the form reading "Saved").
  const outside = invalidPerformance({ restHr: null, maxHr: null, thresholdPace: null, thresholdPower: null, fitnessDays: values.fitnessDays ?? null, fatigueDays: values.fatigueDays ?? null });
  const bad = [...new Set([...unread, ...outside])];
  // Saved by the runner: the values are theirs from now on (the assumptions' checks read this).
  const next = parsePerformance({ ...p, ...Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined)), confirmed: true });
  const edit = (k: keyof typeof texts, v: string) => { setTexts((x) => ({ ...x, [k]: v })); setStatus(null); };

  const now = JSON.stringify({ t: texts, load: p.load, curve: p.curve, sex: p.sex });
  const dirty = saved !== '' && now !== saved;
  /** The changes not saved left: the values as saved. */
  const discard = () => {
    const s = JSON.parse(saved) as { t: typeof texts; load: PerformanceSettings['load']; curve: PerformanceSettings['curve']; sex: PerformanceSettings['sex'] };
    setTexts(s.t);
    setP((q) => ({ ...q, load: s.load, curve: s.curve, sex: s.sex }));
    setStatus(null);
  };
  const save = async () => {
    if (bad.length) return;
    const s = await readSettings(folder);
    // The zones stay as they are: the defaults are not saved as the runner's own.
    // The thresholds of the checks as they are saved now (the card below saves them): not those read when this card opened.
    const performance = { ...next, thresholds: s.performance.thresholds };
    // The heart rates and thresholds are the Log's (lib/settings/measurements): as they are, its entries kept.
    await writeSettings(folder, { schemaVersion: 1, ...(s.defaults ? {} : { zones: s.zones }), performance: { ...performance, restHr: s.performance.restHr, maxHr: s.performance.maxHr, thresholdPace: s.performance.thresholdPace, thresholdPower: s.performance.thresholdPower } });
    setSaved(now);
    setStatus(t('Recomputing the loads…'));
    await runInWorker('context', handle);
    setStatus(t('Saved · loads recomputed'));
    onSaved?.();
  };

  /** A value: its name and what uses it on the left, its field and unit in one column on the right. */
  const field = (k: keyof typeof texts, label: string, unit: string, uses: string, placeholder?: string) => (
    <label className="form-row">
      <span className="form-row-label"><span>{label}</span><small>{uses}</small></span>
      <span className="form-row-input"><input className="input" aria-label={label} aria-invalid={bad.includes(k)} value={texts[k]} placeholder={placeholder} onChange={(e) => edit(k, e.target.value)} /><span className="muted small">{unit}</span></span>
    </label>
  );
  /** A measurement of the runner: its value today (or what "auto" stands for), set in the Log. */
  const measured = (kind: Exclude<MeasureKind, 'zones'>, label: string, value: string, uses: string) => (
    <div className="form-row" role="group" aria-label={label}>
      <span className="form-row-label"><span>{label}</span><small>{uses}</small></span>
      <span className="form-row-input form-row-measured"><strong className="tnum measured-value">{value}</strong>{settings && <MeasuredSince settings={settings} kind={kind} catalog={[]} />}</span>
    </div>
  );
  const inUse = (...models: string[]) => (models.includes(p.load) ? ` · ${t('in use')}` : '');
  const autoText = (v: string | null) => (v ? t('auto: {value}', { value: v }) : t('auto'));
  const paceText = p.thresholdPace !== null ? `${mmss(p.thresholdPace)} min${paceUnit()}` : autoText(auto.pace ? `${mmss(auto.pace)} min${paceUnit()}` : null);
  const powerText = p.thresholdPower !== null ? `${p.thresholdPower} W` : autoText(auto.power ? `${Math.round(auto.power)} W` : null);

  if (!ready) return null;
  return (
    <section className="card settings-perf form-card" aria-label={t('Performance model')}>
      <div className="form-card-head">
        <div>
          <h2>{t('Performance model')}</h2>
          <p className="muted small">{t('How the load of a run is counted, and the values the models rest on. The load model changes the views of Load and Response in')} <Link href="/performance?tab=load">{t('Performance')}</Link>{t(', marked by its name; Capacity and Aerobic do not depend on it.')}</p>
        </div>
        <span className="spacer" />
        {status && <span className="muted small" role="status">{status}</span>}
        {dirty && <button className="btn" onClick={discard}>{t('Cancel')}</button>}
        {dirty && <button className="btn primary" disabled={bad.length > 0} onClick={save}>{t('Save and recompute')}</button>}
        {dirty && bad.length > 0 && <span className="form-error small" role="alert">{t('Not saved: the values marked lie outside their range (fitness {fitness} days, fatigue {fatigue} days), or fatigue is not shorter than fitness.', { fitness: range('fitnessDays'), fatigue: range('fatigueDays') })}</span>}
      </div>
      <LogCallout text={t('The heart rates and the thresholds change with fitness: each is a measurement holding from its day, every run computed by those of its own day. Shown here as they are today.')} />
      <div className="form-section">
        <h3>{t('Load of a run, counted as')}</h3>
        <LoadModelChoice value={p.load} onChoose={(load) => { setP((q) => ({ ...q, load })); setStatus(null); }} runs={have.runs} summaries={have.sums} performance={p} defaultZones={have.defaultZones} criticalSpeed={have.cs} />
      </div>
      <div className="form-section">
        <h3>{t('Curve of your bests, and the predicted times, by')}</h3>
        <CurveModelChoice value={p.curve} onChoose={(curve) => { setP((q) => ({ ...q, curve })); setStatus(null); }} />
      </div>
      <div className="form-section">
        <h3>{t('Heart rate')}</h3>
        <div className="form-rows">
          {measured('restHr', t('Resting heart rate'), `${p.restHr} bpm`, t('Banister TRIMP{inUse}, VO2max from heart rate', { inUse: inUse('trimpBanister') }))}
          {measured('maxHr', t('Maximum heart rate'), p.maxHr !== null ? `${p.maxHr} bpm` : autoText(auto.maxHr ? `${auto.maxHr} bpm` : null), t('Banister TRIMP{inUse}, all-out efforts, VO2max from heart rate · none measured: the highest of your runs', { inUse: inUse('trimpBanister') }))}
          <div className="form-row">
            <span className="form-row-label"><span>{t('Sex')}</span><small>{t('Banister TRIMP{inUse}: its weighting of the heart rate', { inUse: inUse('trimpBanister') })}</small></span>
            <div className="form-row-input">
              <div className="segmented" role="radiogroup" aria-label={t('Sex')}>
                {(['male', 'female'] as const).map((x) => <button key={x} type="button" role="radio" aria-checked={p.sex === x} className={p.sex === x ? 'on' : ''} onClick={() => { setP((q) => ({ ...q, sex: x })); setStatus(null); }}>{x === 'male' ? t('Male') : t('Female')}</button>)}
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* Folded at first, what it holds said on its line (the runner's "thresholds i checks dodaktowo byl trzymal zwiniete"):
          most runners leave them to the runs; open while one is wrong. */}
      <details className="form-section form-fold" open={unfolded} onToggle={(e) => setUnfolded(e.currentTarget.open)}>
        <summary>
          <h3>{t('Thresholds')}</h3>
          <span className="fold-note muted small">{t('Threshold pace {pace} · critical power {power}', {
            pace: p.thresholdPace !== null ? `${mmss(p.thresholdPace)} min${paceUnit()}` : t('from your runs'),
            power: p.thresholdPower !== null ? `${p.thresholdPower} W` : t('from your runs'),
          })}</span>
        </summary>
        <div className="form-rows">
          {measured('thresholdPace', t('Threshold pace'), paceText, `rTSS${inUse('rtss')} · ${t('none measured: your critical speed of the 90 days up to each run')}`)}
          {measured('thresholdPower', t('Critical power'), powerText, `${t('Power TSS')}${inUse('powerTss')} · ${t('none measured: your critical power of the 90 days up to each run')}`)}
        </div>
      </details>
      <div className="form-section">
        <h3>{t('Fitness and fatigue')}</h3>
        <div className="form-rows">
          {field('fitnessDays', t('Fitness (CTL) time constant'), t('days'), t('Every load model · how slowly fitness follows the load; 42 is usual'))}
          {field('fatigueDays', t('Fatigue (ATL) time constant'), t('days'), t('Every load model · how quickly fatigue follows the load; 7 is usual'))}
        </div>
      </div>
    </section>
  );
}
