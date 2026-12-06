'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useConfirm, useFocusTrap } from '@/components';
import { runInWorker, useOpenFolder } from '@/lib/client';
import { dateText, fromPace, msg, number, paceUnit, t, tn, toPace } from '@/lib/i18n';
import { metricInfo, minSec, type MetricInfo } from '@/lib/kernel';
import {
  FROM_RUNS, MEASURE_RANGES, MODEL_KINDS, VALUES_CHANGED, ZONE_ANCHORS, formatBoundaries, isLogZone, isRule, parseBoundaries, readSettings, resolveRule, sameEntry, today, valuesOn,
  withLatest, withMeasurement, withoutMeasurement, writeSettings, zoneMetricsOf, zoneRanges, zoneTint, type MeasureKind, type Measurement, type RunnerValues, type SettingsFile, type ZoneAnchor, type ZoneDef,
} from '@/lib/settings';

/**
 * The runner's measurements and changes in the Log (lib/settings/measurements): their kinds, words and
 * colours, the chips of a day, the dialog of a day, and the values over time.
 */

/** Each kind of entry: its name and its colour, wherever it is marked (the calendar's dots, the legend, the chart). */
export const KIND: Record<MeasureKind, { name: string; color: string }> = {
  restHr: { name: msg('Resting heart rate'), color: 'var(--series-1)' },
  maxHr: { name: msg('Maximum heart rate'), color: 'var(--series-2)' },
  lthr: { name: msg('Lactate threshold heart rate'), color: 'var(--series-6)' },
  aerobicHr: { name: msg('Aerobic threshold heart rate'), color: 'var(--series-5)' },
  thresholdPace: { name: msg('Threshold pace'), color: 'var(--series-3)' },
  thresholdPower: { name: msg('Critical power'), color: 'var(--series-4)' },
  vo2max: { name: msg('VO2max'), color: 'var(--accent)' },
  weight: { name: msg('Body weight'), color: 'var(--text-2)' },
  zones: { name: msg('Zones'), color: 'var(--muted)' },
};
/** The tiles of the values, in groups: the heart rates, the thresholds, fitness and body. */
const GROUPS: { name: string; kinds: Exclude<MeasureKind, 'zones'>[] }[] = [
  { name: msg('Heart rate'), kinds: ['restHr', 'maxHr', 'lthr', 'aerobicHr'] },
  { name: msg('Thresholds'), kinds: ['thresholdPace', 'thresholdPower'] },
  { name: msg('Fitness and body'), kinds: ['vo2max', 'weight'] },
];

/** What zones as shares are of, after the shares: "% of max HR". */
export const ANCHOR_WORDS: Record<ZoneAnchor, string> = { maxHr: msg('% of max HR'), hrReserve: msg('% of HR reserve'), lthr: msg('% of LTHR'), thresholdPace: msg('% of threshold pace'), thresholdPower: msg('% of critical power') };

const mmss = (s: number) => `${minSec(toPace(s))} min${paceUnit()}`;
const at = (day: string) => new Date(`${day}T12:00:00`);
const dayLong = (day: string) => dateText(at(day), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const dayShort = (day: string) => dateText(at(day), { day: 'numeric', month: 'short', year: 'numeric' });

/** An entry's name: its kind, and for zones the metric's. */
export const nameOf = (m: Pick<Measurement, 'kind' | 'metric'>, catalog: readonly MetricInfo[]) =>
  (m.kind === 'zones' ? t('{metric} zones', { metric: t(metricInfo(m.metric!, catalog).name) }) : t(KIND[m.kind].name));

/** A value in words, in the units chosen; zones as shares with the boundaries they give on the day (`held`). */
export function valueText(kind: MeasureKind, metric: string | undefined, value: Measurement['value'], held?: RunnerValues): string {
  if (kind === 'zones' && isRule(value)) {
    const b = held ? resolveRule(value, held) : null;
    return `${value.shares.join(', ')} ${t(ANCHOR_WORDS[value.of])}${b ? ` = ${formatBoundaries(metric!, b)}` : ''}`;
  }
  if (kind === 'zones') return (value as number[]).length ? formatBoundaries(metric!, value as number[]) : t('No zones');
  if (value === null) return FROM_RUNS.includes(kind) ? t('from the runs') : t('not measured');
  if (kind === 'thresholdPace') return mmss(value as number);
  if (kind === 'thresholdPower') return `${number(value as number)} W`;
  if (kind === 'vo2max') return `${number(value as number, 1)} ml/kg/min`;
  if (kind === 'weight') return `${number(value as number, 1)} kg`;
  return `${number(value as number)} bpm`;
}

/** A value as typed into its field. */
function valueField(kind: MeasureKind, metric: string | undefined, value: Measurement['value'] | undefined): string {
  if (value === undefined || value === null) return '';
  if (kind === 'zones') return isRule(value) ? value.shares.join(', ') : formatBoundaries(metric!, value as number[]);
  if (kind === 'thresholdPace') return minSec(toPace(value as number));
  return String(value);
}

/** A value typed, read: undefined when it does not read or lies outside its range. Empty is "from the runs" (null), or no zones. */
function parseValue(kind: MeasureKind, metric: string | undefined, text: string, of: ZoneAnchor | 'fixed' = 'fixed'): Measurement['value'] | undefined {
  if (kind === 'zones' && of !== 'fixed') {
    const shares = text.split(/[\s,;]+/).filter((p) => p !== '').map(Number);
    return shares.length && shares.every((x) => Number.isFinite(x) && x > 0 && x <= 300) ? { of, shares: [...new Set(shares)].sort((a, b) => a - b) } : undefined;
  }
  if (kind === 'zones') return parseBoundaries(metric!, text) ?? undefined;
  if (!text.trim()) return FROM_RUNS.includes(kind) ? null : undefined;
  let v: number;
  if (kind === 'thresholdPace') {
    const m = text.trim().match(/^(\d{1,2}):([0-5]\d)$/);
    if (!m) return undefined;
    v = fromPace(Number(m[1]) * 60 + Number(m[2]));
  } else v = Number(text.trim().replace(',', '.'));
  const [lo, hi] = MEASURE_RANGES[kind];
  return Number.isFinite(v) && v >= lo && v <= hi ? v : undefined;
}

/** A short name for a chip in a day of the Log. */
const SHORT: Record<Exclude<MeasureKind, 'zones'>, string> = { restHr: msg('Resting HR'), maxHr: msg('Max HR'), lthr: msg('LTHR'), aerobicHr: msg('LT1 HR'), thresholdPace: msg('Threshold'), thresholdPower: msg('CP'), vo2max: msg('VO2max'), weight: msg('Weight') };

/** An entry as a chip of a day: its kind's colour, a short name and its value. */
export function MeasureChip({ m, catalog, onOpen }: { m: Measurement; catalog: readonly MetricInfo[]; onOpen: () => void }) {
  const value = m.kind === 'zones' ? '' : m.value === null ? t('auto') : m.kind === 'thresholdPace' ? minSec(toPace(m.value as number)) : number(m.value as number, m.kind === 'vo2max' || m.kind === 'weight' ? 1 : 0);
  const label = m.kind === 'zones' ? nameOf(m, catalog) : `${t(SHORT[m.kind])} ${value}`;
  return (
    <button type="button" className="measure-chip" title={`${nameOf(m, catalog)}: ${valueText(m.kind, m.metric, m.value)}${m.note ? ` · ${m.note}` : ''}`} onClick={onOpen}>
      <i className="measure-dot" style={{ background: KIND[m.kind].color }} />
      <span>{label}</span>
    </button>
  );
}

/** The settings with the measurements, read again on every change of them (here, in Settings, in the Log). */
export function useMeasurements(): [SettingsFile | null, (s: SettingsFile) => void] {
  const { folder } = useOpenFolder();
  const [settings, setSettings] = useState<SettingsFile | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const again = () => setVersion((v) => v + 1);
    window.addEventListener(VALUES_CHANGED, again);
    return () => window.removeEventListener(VALUES_CHANGED, again);
  }, []);
  useEffect(() => { readSettings(folder).then(setSettings).catch(() => undefined); }, [folder, version]);
  return [settings, setSettings];
}

/**
 * The measurements written, read back, and said to whatever shows them; then the loads recomputed, as
 * the runs of those days are computed by other values. `onStatus` hears the state of the saving.
 */
export function useSaveMeasurements(onStatus: (s: string | null) => void): (settings: SettingsFile, next: Measurement[]) => Promise<SettingsFile> {
  const { folder, handle } = useOpenFolder();
  return async (settings, next) => {
    onStatus(t('Saving…'));
    // The file's current values in step with the latest entries, as they are read (not one save behind).
    const synced = withLatest({ ...settings, measurements: next });
    await writeSettings(folder, { schemaVersion: 1, ...(settings.defaults ? {} : { zones: synced.zones }), performance: synced.performance, measurements: next });
    const read = await readSettings(folder);
    window.dispatchEvent(new Event(VALUES_CHANGED));
    onStatus(t('Recomputing the loads…'));
    await runInWorker('context', handle);
    onStatus(t('Saved · loads recomputed'));
    return read;
  };
}

/**
 * A day of the Log's measurements (the runner's "zmienic tab runs w callendar i tam dac mozliwosc dodawania pomiarow ...
 * biegi to tez przeciez pomiar"): its entries, each edited, moved to another day or removed, a new one added, and the
 * values that held on it. A dialog over the Log; Esc or a click beside it closes it.
 */
export function MeasureDay({ day, settings, runs, catalog, onCommit, onClose, status, add }: {
  day: string; settings: SettingsFile; runs: number; catalog: readonly MetricInfo[];
  /** what is picked to add when it opens: a kind, or `zones:<metric>` (a link from Settings) */
  add?: string;
  onCommit: (next: Measurement[]) => Promise<void>;
  onClose: () => void;
  /** the state of the saving */
  status: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box);
  const [confirmDialog, confirm] = useConfirm();
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    // The value of what is picked (a link from Settings), else the first tile: one selector would take the earlier in the page.
    (box.current?.querySelector<HTMLElement>('.measure-form .measure-value input') ?? box.current?.querySelector<HTMLElement>('.measure-tile'))?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[role="alertdialog"]')) close.current(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const ms = settings.measurements ?? [];
  const entries = ms.filter((m) => m.day === day);
  const held = valuesOn(settings, day);
  const [editing, setEditing] = useState<Measurement | null>(null);
  const zoneMetrics = zoneMetricsOf(catalog).filter((m) => isLogZone(m.key));
  const remove = async (m: Measurement) => {
    if (!(await confirm({ title: t('Remove this entry?'), message: t('{name} of {day}: the entry before it then holds until the next.', { name: nameOf(m, catalog), day: dayShort(m.day) }), confirm: t('Remove'), danger: true }))) return;
    await onCommit(withoutMeasurement(ms, m));
  };
  return (
    <div className="confirm-backdrop" onClick={onClose}>
    <div ref={box} className="measure-dialog" role="dialog" aria-modal="true" aria-labelledby="measure-day-title" onClick={(e) => e.stopPropagation()}>
      <div className="measure-head">
        <div>
          <h2 id="measure-day-title">{dayLong(day)}</h2>
          <p className="muted small">{runs ? tn(runs, '{n} run this day', '{n} runs this day') : t('No run this day')}</p>
        </div>
        <span className="spacer" />
        {status && <span className="muted small" role="status">{status}</span>}
        <button type="button" className="btn sm" onClick={onClose}>{t('Close')}</button>
      </div>

      {entries.length > 0 && <h3>{t('Measured this day')}</h3>}
      {entries.length > 0 && <ul className="measure-entries">
        {entries.map((m) => (
          <li key={`${m.kind}:${m.metric ?? ''}`}>
            {editing && sameEntry(editing, m) ? (
              <EntryForm initial={m} what={whatOf(m)} day={day} held={held} catalog={catalog} onCancel={() => setEditing(null)}
                onSave={async (next) => { setEditing(null); await onCommit(withMeasurement(withoutMeasurement(ms, m), next)); }} />
            ) : (
              <>
                <i className="measure-dot" style={{ background: KIND[m.kind].color }} />
                <span className="measure-entry-text">
                  <span>{nameOf(m, catalog)}</span>
                  <strong className="tnum">{valueText(m.kind, m.metric, m.value, held)}</strong>
                  {m.note && <small className="muted">{m.note}</small>}
                </span>
                <span className="measure-entry-actions">
                  <button type="button" className="btn sm" aria-label={t('Edit {name}', { name: nameOf(m, catalog) })} onClick={() => setEditing(m)}>{t('Edit')}</button>
                  <button type="button" className="btn sm" aria-label={t('Remove {name}', { name: nameOf(m, catalog) })} onClick={() => remove(m)}>{t('Remove')}</button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>}

      <h3>{t('What did you measure?')}</h3>
      <AddEntry day={day} held={held} catalog={catalog} zoneMetrics={zoneMetrics} initial={add} onSave={(m) => onCommit(withMeasurement(ms, m))} />

      {confirmDialog}
    </div>
    </div>
  );
}

/** What an entry sets: a kind, or `zones:<metric>`. */
// i18n-ignore
const ZONES_OF = 'zones:';
const whatOf = (m: Pick<Measurement, 'kind' | 'metric'>) => (m.kind === 'zones' ? ZONES_OF + m.metric : m.kind);
// i18n-ignore
const kindOf = (what: string): MeasureKind => (what.startsWith(ZONES_OF) ? 'zones' : (what as MeasureKind));
const metricOf = (what: string): string | undefined => (what.startsWith(ZONES_OF) ? what.slice(ZONES_OF.length) : undefined);
/** A pace typed as minutes and seconds. */
// i18n-ignore
const PACE_FORMAT = 'm:ss';
/** The unit a value is typed in. */
const unitOf = (kind: MeasureKind): string => (kind === 'thresholdPace' ? `min${paceUnit()}` : kind === 'thresholdPower' ? 'W' : kind === 'vo2max' ? 'ml/kg/min' : kind === 'weight' ? 'kg' : kind === 'zones' ? '' : 'bpm');
/** The range a value may lie in, as the runner reads it. */
function rangeText(kind: Exclude<MeasureKind, 'zones'>): string {
  const [lo, hi] = MEASURE_RANGES[kind];
  // A pace's range from the fast end, as its numbers grow.
  return kind === 'thresholdPace' ? `${minSec(toPace(lo))}–${minSec(toPace(hi))}` : `${lo}–${hi}`;
}

/**
 * What the runner measured, picked from tiles ("popracuj nad UX - menu do wyboru co mierzycm i podaniu
 * wartosci"): the heart rates and thresholds, then the zones that change with fitness, each tile with what
 * holds on the day; picked, the form of its value below.
 */
function AddEntry({ day, held, catalog, zoneMetrics, initial, onSave }: {
  day: string; held: RunnerValues; catalog: readonly MetricInfo[]; zoneMetrics: { key: string; title: string }[];
  /** what is picked when the dialog opens (a link from Settings: ?add=) */
  initial?: string;
  onSave: (m: Measurement) => void | Promise<void>;
}) {
  const offered = [...GROUPS.flatMap((g) => g.kinds), ...zoneMetrics.map((m) => ZONES_OF + m.key)];
  const [what, setWhat] = useState<string | null>(initial && offered.includes(initial) ? initial : null);
  const tile = (w: string) => {
    const kind = kindOf(w);
    const metric = metricOf(w);
    const zones = metric ? held.zones[metric] ?? [] : [];
    const now = kind === 'zones' ? (zones.length ? tn(zones.length + 1, '{n} zone', '{n} zones') : t('No zones')) : valueText(kind, undefined, held[kind as Exclude<MeasureKind, 'zones'>]);
    return (
      <button key={w} type="button" role="radio" aria-checked={what === w} className={`measure-tile${what === w ? ' on' : ''}`} onClick={() => setWhat(what === w ? null : w)}>
        <i className="measure-dot" style={{ background: KIND[kind].color }} />
        <span className="measure-tile-name">{nameOf({ kind, metric }, catalog)}</span>
        <span className="measure-tile-now tnum">{now}</span>
      </button>
    );
  };
  return (
    <div className="measure-add-entry">
      <div className="measure-tiles" role="radiogroup" aria-label={t('What did you measure?')}>
        {GROUPS.map((g) => [<span key={g.name} className="measure-tiles-group">{t(g.name)}</span>, ...g.kinds.map(tile)])}
        {zoneMetrics.length > 0 && <span className="measure-tiles-group">{t('Zones')}</span>}
        {zoneMetrics.map((m) => tile(ZONES_OF + m.key))}
      </div>
      {what ? (
        <EntryForm key={what} what={what} day={day} held={held} catalog={catalog} onCancel={() => setWhat(null)}
          onSave={async (m) => { await onSave(m); setWhat(null); }} />
      ) : <p className="muted small measure-pick">{t('Pick what you measured; it holds from this day until the next measurement of it.')}</p>}
    </div>
  );
}

/** An entry typed: its value (for zones as boundaries or shares of a measurement, previewed), a note; when it is edited, its day too. */
function EntryForm({ initial, what, day, held, catalog, onSave, onCancel }: {
  initial?: Measurement; what: string; day: string; held: RunnerValues; catalog: readonly MetricInfo[];
  onSave: (m: Measurement) => void | Promise<void>; onCancel: () => void;
}) {
  const kind = kindOf(what);
  const metric = metricOf(what);
  const anchors = metric ? ZONE_ANCHORS[metric] ?? [] : [];
  const [of, setOf] = useState<ZoneAnchor | 'fixed'>(initial && isRule(initial.value) ? initial.value.of : 'fixed');
  /** what held on the day: the value a new entry starts from */
  const heldValue: Measurement['value'] = kind === 'zones' ? held.zones[metric!] ?? [] : held[kind];
  const [text, setText] = useState(valueField(kind, metric, initial ? initial.value : heldValue));
  const [note, setNote] = useState(initial?.note ?? '');
  const [when, setWhen] = useState(initial?.day ?? day);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  const value = parseValue(kind, metric, text, kind === 'zones' ? of : 'fixed');
  // The maximum heart rate above the resting one of that day.
  const against = typeof value !== 'number' ? false
    : kind === 'maxHr' ? value <= held.restHr
      : kind === 'restHr' ? held.maxHr !== null && value >= held.maxHr
        : kind === 'lthr' || kind === 'aerobicHr' ? value <= held.restHr || (held.maxHr !== null && value >= held.maxHr) : false;
  const bad = value === undefined || against || when > today();
  const pickOf = (o: ZoneAnchor | 'fixed') => {
    setOf(o);
    setText(o === 'fixed' ? valueField('zones', metric, heldValue) : anchors.find((a) => a.of === o)!.shares.join(', '));
  };
  /** A step up or down from the value typed (or the one held): 1 bpm, 5 s of pace, 5 W. */
  const nudge = (sign: 1 | -1) => {
    if (kind === 'thresholdPace') {
      const m = text.trim().match(/^(\d{1,2}):([0-5]\d)$/);
      const base = m ? Number(m[1]) * 60 + Number(m[2]) : heldValue !== null ? Math.round(toPace(heldValue as number)) : 300;
      setText(minSec(Math.max(60, base + sign * 5)));
    } else {
      const start: Record<string, number> = { thresholdPower: 250, restHr: 55, maxHr: 185, lthr: 165, aerobicHr: 145, vo2max: 50, weight: 70 };
      const step: Record<string, number> = { thresholdPower: 5, vo2max: 0.5, weight: 0.1 };
      const base = Number(text.trim().replace(',', '.')) || (heldValue as number | null) || start[kind];
      setText(String(Math.round((base + sign * (step[kind] ?? 1)) * 10) / 10));
    }
  };
  // The zones the value gives on that day: boundaries as typed, or shares resolved by that day's values.
  const zones = kind !== 'zones' || value === undefined ? null : isRule(value) ? resolveRule(value, held) : (value as number[]);
  const optional = FROM_RUNS.includes(kind);
  const save = async () => {
    if (bad || busy) return;
    setBusy(true);
    try { await onSave({ day: when, kind, ...(metric ? { metric } : {}), value: value as ZoneDef | number | null, ...(note.trim() ? { note: note.trim() } : {}) }); } finally { setBusy(false); }
  };
  const name = nameOf({ kind, metric }, catalog);
  const heldText = kind === 'zones' ? ((heldValue as number[]).length ? formatBoundaries(metric!, heldValue as number[]) : t('No zones')) : valueText(kind, undefined, heldValue);
  return (
    <form className="measure-form" aria-label={initial ? t('Edit {name}', { name }) : t('New entry: {name}', { name })} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="measure-form-head">
        <i className="measure-dot" style={{ background: KIND[kind].color }} />
        <strong>{name}</strong>
        <span className="muted small tnum">{t('That day until now: {value}', { value: heldText })}</span>
      </div>
      {anchors.length > 0 && (
        <div className="segmented measure-of" role="radiogroup" aria-label={t('Zones as')}>
          {(['fixed', ...anchors.map((a) => a.of)] as const).map((o) => (
            <button key={o} type="button" role="radio" aria-checked={of === o} className={of === o ? 'on' : ''} onClick={() => pickOf(o)}>{o === 'fixed' ? t('Boundaries') : t(ANCHOR_WORDS[o])}</button>
          ))}
        </div>
      )}
      <div className="measure-value-row">
        {kind !== 'zones' && <button type="button" className="btn sm measure-step" aria-label={t('Less')} onClick={() => nudge(-1)}>−</button>}
        <label className={`measure-value${kind === 'zones' ? ' wide' : ''}`}>
          <input ref={input} className="input" inputMode={kind === 'zones' || kind === 'thresholdPace' ? 'text' : kind === 'vo2max' || kind === 'weight' ? 'decimal' : 'numeric'} aria-label={t('Value')} aria-invalid={(value === undefined && text.trim() !== '') || against}
            placeholder={kind === 'zones' ? (of !== 'fixed' ? t('e.g. 60, 70, 80, 90') : t('e.g. 120, 140, 155, 170')) : kind === 'thresholdPace' ? PACE_FORMAT : optional ? t('from the runs') : ''}
            value={text} onChange={(e) => setText(e.target.value)} />
          <span className="measure-unit">{kind === 'zones' ? (of !== 'fixed' ? '%' : unitOf(kind)) : unitOf(kind)}</span>
        </label>
        {kind !== 'zones' && <button type="button" className="btn sm measure-step" aria-label={t('More')} onClick={() => nudge(1)}>+</button>}
      </div>
      <div className="measure-hint small">
        {against ? <span className="form-error" role="alert">{kind === 'lthr' || kind === 'aerobicHr' ? t('A threshold heart rate lies between the resting and the maximum of that day.') : t('The maximum heart rate must lie above the resting one of that day.')}</span>
          : value === undefined && text.trim() !== '' ? <span className="form-error" role="alert">{kind === 'zones' ? (of !== 'fixed' ? t('Write each share as a number of per cent.') : metric && zoneMetricsOf(catalog).find((m) => m.key === metric)?.pace ? t('Write each boundary as m:ss, e.g. 5:30.') : t('Write each boundary as a number.')) : kind === 'thresholdPace' ? t('Write the pace as m:ss.') : t('Outside its range.')}</span>
            : kind === 'zones' ? (zones === null ? <span className="muted">{t('Needs a value of the measurement on that day.')}</span> : zones.length ? <ZoneChips metric={metric!} catalog={catalog} boundaries={zones} /> : <span className="muted">{t('No zones')}</span>)
              : <span className="muted">{t('Range {range} {unit}', { range: rangeText(kind), unit: unitOf(kind) })}{optional ? ` · ${t('empty: from your runs')}` : ''}</span>}
      </div>
      <div className="measure-form-row">
        <input className="input sm measure-note" aria-label={t('Note')} placeholder={t('Note, e.g. lab test')} value={note} onChange={(e) => setNote(e.target.value)} />
        {initial && <input type="date" className="input sm" aria-label={t('Day')} value={when} max={today()} onChange={(e) => e.target.value && setWhen(e.target.value)} />}
      </div>
      <div className="measure-form-row measure-form-actions">
        <button type="button" className="btn sm" onClick={onCancel}>{t('Cancel')}</button>
        <button type="submit" className="btn sm primary" disabled={bad || busy}>{initial ? t('Save') : t('Add to the Log')}</button>
      </div>
    </form>
  );
}

/** The zones boundaries give, as coloured chips: Z1 … Zn with their ranges (pace read from the slow end). */
export function ZoneChips({ metric, boundaries, catalog, label }: { metric: string; boundaries: number[]; catalog: readonly MetricInfo[]; label?: string }) {
  const pace = metricInfo(metric, catalog).display === 'pace';
  const show = (v: number) => (pace ? minSec(toPace(v)) : number(v));
  const ranges = zoneRanges(metric, boundaries);
  return (
    <div className="zone-chips" aria-label={label ?? t('{metric} zones', { metric: t(metricInfo(metric, catalog).name) })}>
      {ranges.map((r, i) => {
        const text = pace
          ? (r.hi === null ? `> ${show(r.lo!)}` : r.lo === null ? `≤ ${show(r.hi)}` : `${show(r.hi)}–${show(r.lo)}`)
          : (r.lo === null ? `< ${show(r.hi!)}` : r.hi === null ? `≥ ${show(r.lo)}` : `${show(r.lo)}–${show(r.hi)}`);
        return <span key={i} className="zone-chip" style={{ background: zoneTint(i, ranges.length, 30) }}><b>Z{i + 1}</b> {text}</span>;
      })}
    </div>
  );
}

/** The latest entry of a value or of a metric's zones up to today: since when it holds. */
export function latestOf(settings: SettingsFile, kind: MeasureKind, metric?: string): Measurement | undefined {
  const now = today();
  return (settings.measurements ?? []).filter((m) => m.kind === kind && (kind !== 'zones' || m.metric === metric) && m.day <= now).at(-1);
}

/** The Log's link to add a measurement of a kind today (the Log opens the day with it picked). */
export const measureHref = (what?: string) => {
  const q = new URLSearchParams({ day: today(), ...(what ? { add: what } : {}) });
  return `/?${q.toString()}`;
};

/**
 * Where the values that change with fitness are set, wherever they are shown ("informacja ze dodaj do
 * dziennika powinna byc lepiej wyswietlana nie tylko prosty tekst"): a callout with the way to the Log.
 */
export function LogCallout({ text }: { text: string }) {
  return (
    <aside className="log-callout" aria-label={t('Measured in the Log')}>
      <svg className="log-callout-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5" />
      </svg>
      <div className="log-callout-text">
        <strong>{t('Measured in the Log')}</strong>
        <span className="muted small">{text}</span>
      </div>
      <Link className="btn sm primary" href={measureHref()}>{t('Add a measurement')}</Link>
    </aside>
  );
}

/** A value shown where it is used, set in the Log: since when it holds, and a button to measure it again. */
export function MeasuredSince({ settings, kind, metric, catalog }: { settings: SettingsFile; kind: MeasureKind; metric?: string; catalog: readonly MetricInfo[] }) {
  const last = latestOf(settings, kind, metric);
  const name = nameOf({ kind, metric }, catalog);
  // No entry, but a value of the runner's own (saved before the Log, or by the wizard): it holds on every day.
  const own = kind === 'zones' ? !settings.defaults && !!settings.zones[metric!]?.length : settings.performance.confirmed && (MODEL_KINDS as readonly string[]).includes(kind) && settings.performance[kind as (typeof MODEL_KINDS)[number]] !== null;
  return (
    <span className="measured-since">
      <span className="measured-badge small">{last ? t('since {day}', { day: dayShort(last.day) }) : own ? t('every day') : t('not measured')}</span>
      <Link className="btn sm" href={measureHref(whatOf({ kind, metric }))} aria-label={t('New measurement: {name}', { name })}>{t('New measurement')}</Link>
    </span>
  );
}
