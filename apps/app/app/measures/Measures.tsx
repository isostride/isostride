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
/** What zones as shares are of, after the shares: "% of max HR". */
export const ANCHOR_WORDS: Record<ZoneAnchor, string> = { maxHr: msg('% of max HR'), hrReserve: msg('% of HR reserve'), lthr: msg('% of LTHR'), thresholdPace: msg('% of threshold pace'), thresholdPower: msg('% of critical power') };

const mmss = (s: number) => `${minSec(toPace(s))} min${paceUnit()}`;
const at = (day: string) => new Date(`${day}T12:00:00`);
export const dayShort = (day: string) => dateText(at(day), { day: 'numeric', month: 'short', year: 'numeric' });

/** What an entry sets: a kind, or `zones:<metric>` (the Log's ?add=). */
// i18n-ignore
export const ZONES_OF = 'zones:';
export const whatOf = (m: Pick<Measurement, 'kind' | 'metric'>) => (m.kind === 'zones' ? ZONES_OF + m.metric : m.kind);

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
