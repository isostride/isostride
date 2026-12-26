'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { useConfirm, useFocusTrap } from '@/components';
import { dateText, fromPace, msg, t, tn, toPace } from '@isostride/core/i18n';
import { minSec, type MetricInfo } from '@isostride/core/kernel';
import {
  DAY_NOTE_MAX, FROM_RUNS, MEASURE_RANGES, ZONE_ANCHORS, formatBoundaries, isLogZone, isRule, measureUnit, parseBoundaries, resolveRule, sameEntry, today, trimNote, valuesOn, withMeasurement, withoutMeasurement, zoneMetricsOf,
  type MeasureKind, type Measurement, type RunnerValues, type SettingsFile, type ZoneAnchor, type ZoneDef,
} from '@isostride/core/settings';
import { ANCHOR_WORDS, KIND, NOTE, ZONES_OF, ZoneChips, dayShort, nameOf, valueText, whatOf, type ChangeMeasurements } from './Measures';

/**
 * The dialog of a day of the Log (app/measures/Measures holds what the rest of the app shows of the
 * measurements): loaded when a day is opened, so the Log's screen does not carry its form.
 */

const dayLong = (day: string) => dateText(new Date(`${day}T12:00:00`), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** The tiles of the values, in groups: the heart rates, the thresholds, fitness and body. */
const GROUPS: { name: string; kinds: Exclude<MeasureKind, 'zones'>[] }[] = [
  { name: msg('Heart rate'), kinds: ['restHr', 'maxHr', 'lthr', 'aerobicHr'] },
  { name: msg('Thresholds'), kinds: ['thresholdPace', 'thresholdPower'] },
  { name: msg('Fitness and body'), kinds: ['vo2max', 'weight'] },
];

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

/**
 * The day's note: what the runner wants remembered of it (ill, travelling), typed and saved; emptied and
 * saved, it is gone. `draft` holds a text not saved yet, kept when the dialog closes: words typed are not lost.
 */
function DayNote({ note, focus, draft, onSave }: { note: string; focus: boolean; draft: RefObject<string | null>; onSave: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState(note);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (focus) input.current?.focus(); }, [focus]);
  const changed = trimNote(text) !== note;
  const save = async () => {
    if (!changed || busy) return;
    setBusy(true);
    draft.current = null;
    if (!(await onSave(text))) draft.current ??= text;
    setBusy(false);
    // The button goes when there is nothing more to save: the focus stays in the note.
    input.current?.focus();
  };
  return (
    <form className="day-note" aria-label={t('Note of the day')} onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {/* Save beside the name, its place held while there is nothing to save: the dialog does not move as one types. */}
      <div className="day-note-head">
        <h3 id="day-note-title">{t('Note')}</h3>
        <button type="submit" className={`btn sm primary${changed ? '' : ' none'}`} disabled={busy}>{t('Save note')}</button>
      </div>
      <textarea ref={input} rows={2} maxLength={DAY_NOTE_MAX} aria-labelledby="day-note-title" placeholder={t('What to remember of this day, e.g. ill, travelling, slept badly')} value={text}
        onChange={(e) => { setText(e.target.value); draft.current = trimNote(e.target.value) === note ? null : e.target.value; }}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void save(); } }} />
    </form>
  );
}

/**
 * A day of the Log's measurements (the Runs tab became a calendar where measurements are added too,
 * since a run is a measurement as well): its entries, each edited, moved to another day or removed, a new one added, and the
 * values that held on it. A dialog over the Log; Esc or a click beside it closes it.
 */
export function MeasureDay({ day, settings, runs, catalog, note, onNote, onCommit, onClose, status, add }: {
  day: string; settings: SettingsFile; runs: number; catalog: readonly MetricInfo[];
  /** the day's note, empty without one; null when the notes could not be read */
  note: string | null;
  /** writes the note; false when it could not be written */
  onNote: (text: string) => Promise<boolean>;
  /** what is picked to add when it opens: a kind, or `zones:<metric>` (a link from Settings), or the day's note (NOTE) */
  add?: string;
  onCommit: (change: ChangeMeasurements) => Promise<void>;
  onClose: () => void;
  /** the state of the saving */
  status: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box);
  const [confirmDialog, confirm] = useConfirm();
  const draft = useRef<string | null>(null);
  const finish = () => {
    if (draft.current !== null) void onNote(draft.current);
    draft.current = null;
    onClose();
  };
  const close = useRef(finish);
  useEffect(() => { close.current = finish; });
  useEffect(() => {
    // The value of what is picked (a link from Settings), else the first tile: one selector would take the earlier in the page.
    // The note, when it is what is picked, takes the focus itself.
    if (add !== NOTE) (box.current?.querySelector<HTMLElement>('.measure-form .measure-value input') ?? box.current?.querySelector<HTMLElement>('.measure-tile'))?.focus();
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
    await onCommit((all) => withoutMeasurement(all, m));
  };
  /** An entry changed; moved to a day that has one of its value already, only once the runner lets it take that one's place. */
  const edit = async (m: Measurement, next: Measurement) => {
    const taken = sameEntry(next, m) ? undefined : ms.find((x) => sameEntry(x, next));
    if (taken && !(await confirm({
      title: t('Replace the entry of that day?'),
      message: t('{day} already has {name}: {value}. The entry you move takes its place.', { day: dayShort(taken.day), name: nameOf(taken, catalog), value: valueText(taken.kind, taken.metric, taken.value, valuesOn(settings, taken.day)) }),
      confirm: t('Replace'), danger: true,
    }))) return;
    setEditing(null);
    await onCommit((all) => withMeasurement(withoutMeasurement(all, m), next));
  };
  return (
    <div className="confirm-backdrop" onClick={finish}>
    <div ref={box} className="measure-dialog" role="dialog" aria-modal="true" aria-labelledby="measure-day-title" onClick={(e) => e.stopPropagation()}>
      <div className="measure-head">
        <div>
          <h2 id="measure-day-title">{dayLong(day)}</h2>
          <p className="muted small">{runs ? tn(runs, '{n} run this day', '{n} runs this day') : t('No run this day')}</p>
        </div>
        <span className="spacer" />
        {status && <span className="muted small" role="status">{status}</span>}
        <button type="button" className="btn sm" onClick={finish}>{t('Close')}</button>
      </div>

      {note !== null && <DayNote note={note} focus={add === NOTE} draft={draft} onSave={onNote} />}

      {entries.length > 0 && <h3>{t('Measured this day')}</h3>}
      {entries.length > 0 && <ul className="measure-entries">
        {entries.map((m) => (
          <li key={`${m.kind}:${m.metric ?? ''}`}>
            {editing && sameEntry(editing, m) ? (
              <EntryForm initial={m} what={whatOf(m)} day={day} held={held} catalog={catalog} onCancel={() => setEditing(null)}
                onSave={(next) => edit(m, next)} />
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
      <AddEntry day={day} held={held} catalog={catalog} zoneMetrics={zoneMetrics} initial={add} onSave={(m) => onCommit((all) => withMeasurement(all, m))} />

      {confirmDialog}
    </div>
    </div>
  );
}

// i18n-ignore
const kindOf = (what: string): MeasureKind => (what.startsWith(ZONES_OF) ? 'zones' : (what as MeasureKind));
const metricOf = (what: string): string | undefined => (what.startsWith(ZONES_OF) ? what.slice(ZONES_OF.length) : undefined);
/** A pace typed as minutes and seconds. */
// i18n-ignore
const PACE_FORMAT = 'm:ss';
/** The unit a value is typed in. */
const unitOf = measureUnit;
/** The range a value may lie in, as the runner reads it. */
function rangeText(kind: Exclude<MeasureKind, 'zones'>): string {
  const [lo, hi] = MEASURE_RANGES[kind];
  // A pace's range from the fast end, as its numbers grow.
  return kind === 'thresholdPace' ? `${minSec(toPace(lo))}–${minSec(toPace(hi))}` : `${lo}–${hi}`;
}

/**
 * What the runner measured, picked from tiles (a better way to choose what was measured and to give
 * its value): the heart rates and thresholds, then the zones that change with fitness, each tile with what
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
