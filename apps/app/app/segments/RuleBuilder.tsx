'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ofMoment, useMetrics } from '@/components';
import { TAG, dimensionsWith, isSet, predicateOf, withPredicate, type Dimension, type Predicate, REFERENCE_SHAPES, patternKey, patternName, repsName, type LayoutFilter, RULE_TOLERANCES, SHOWN_WORDS, STATS, STAT_LABEL, STRETCH_PRESETS, lengthName, ruleName, ruleOf, shownName, type BlockDefinition, type BlockInstance, type BlockStart, type Conditions, type Pick, type Rule, type RuleShape, type RunFilter, type Stat, type Tolerances, shapeName } from '@/lib/blocks';
import { NO_BOUNDS, boundsOf, filterOf, isBound, withBounds, type Bounds } from './conditions';
import { PERIOD_PRESETS, presetDates, type PeriodPreset } from './periods';
import { instancesInWorker, useLocale } from '@/lib/client';
import { date, pace as fmtPace } from '@/lib/format';
import { MILE, distanceUnit, fromDistance, fromPace, msg, number, paceUnit, t, tn, toDistance, toPace, units } from '@/lib/i18n';
import type { FoundLayout } from './options';
import { minSec } from '@/lib/kernel';
import { parseClock } from '@/lib/load';

export interface BuilderOptions {
  workoutTypes: string[];
  techniqueCues: string[];
  shoes: string[];
  heartRateSources: string[];
  devices: string[];
  /** the years of the runs, the latest first */
  years?: string[];
  /** the layouts of laps the runs follow (requirement "Segments by lap layout") */
  layouts: FoundLayout[];
  /** the runner's own kinds of tag, with their values; and the names the runner gave the built-in ones */
  kinds?: { id: string; name: string; values: string[] }[];
  kindNames?: Record<string, string>;
  /** the dimensions of a range some run has a value of, or the Log an entry of (lib/blocks/dimensions): offered to choose runs by */
  ranges?: string[];
}

const mmss = (sec: number) => minSec(sec);
/** A pace kept in s/km, as m:ss in the units chosen (requirement "Units chosen"), and read back from them. */
const paceText = (secPerKm: number) => minSec(toPace(secPerKm));
const parsePace = (text: string): number | null => {
  if (!text.trim()) return null;
  const [m, s] = text.split(':').map(Number);
  return Number.isFinite(m) ? fromPace(m * 60 + (s || 0)) : null;
};
/** The lengths a fastest stretch is offered in: by the clock, and by distance in the unit shown (1, 2, 5, 10 mi in miles). */
const stretchPresets = () => (units() === 'imperial' ? [...STRETCH_PRESETS.filter((w) => w.kind === 'time'), ...[1, 2, 5, 10].map((n) => ({ kind: 'distance' as const, target: n * MILE }))] : STRETCH_PRESETS);
const parseNum = (text: string, scale = 1): number | null => {
  if (!text.trim()) return null;
  const n = Number(text.replace(',', '.'));
  return Number.isFinite(n) ? n * scale : null;
};
const PRESET_LABEL: Record<PeriodPreset, string> = { all: msg('All runs'), month: msg('Last 30 days'), quarter: msg('Last 3 months'), year: msg('This year') };
const PICKS: [Pick, string][] = [['best', msg('The fastest one')], ['all', msg('Every one')]];
/** A preset length as its pill shows it: "5 min", "10 km". */
const stretchLabel = (w: { kind: 'time' | 'distance'; target: number }) => lengthName(w.kind, w.target, SHOWN_WORDS);
/** A number as a field shows it, in the language in use; read back with a comma or a point. */
const num = (v: number) => number(v);
/** The dimensions (lib/blocks/dimensions), each listed with its attributes, in this order. */
const GROUP_WORDS: Record<Dimension['group'], string> = { time: msg('Time'), training: msg('Training'), gear: msg('Gear'), conditions: msg('Conditions'), athlete: msg('The runner that day') };

/** A pair of inputs for one range; the value is kept in the rule's unit. */
function Range({ label, names, unit, from, to, show, parse, onChange }: {
  label: string; names: [string, string]; unit: string; from: number | null; to: number | null;
  show: (v: number) => string; parse: (text: string) => number | null; onChange: (from: number | null, to: number | null) => void;
}) {
  return (
    <div className="field">
      <span>{label}</span>
      <span className="range">
        <input aria-label={names[0]} placeholder={t('from')} defaultValue={from === null ? '' : show(from)} onChange={(e) => onChange(parse(e.target.value), to)} />
        <span className="muted">–</span>
        <input aria-label={names[1]} placeholder={t('to')} defaultValue={to === null ? '' : show(to)} onChange={(e) => onChange(from, parse(e.target.value))} />
        <span className="muted small unit">{unit}</span>
      </span>
    </div>
  );
}


/** Pills toggling the values of a list; none chosen means any. */
function Picks({ label, options, chosen, onChange, nameOf = (o) => o }: { label: string; options: string[]; chosen: string[]; onChange: (v: string[]) => void; nameOf?: (o: string) => string }) {
  if (!options.length) return null;
  return (
    <div className="field picks">
      <span>{label}</span>
      <span className="metric-picker" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o} type="button" className={`pill ${chosen.includes(o) ? 'on' : ''}`} aria-pressed={chosen.includes(o)} onClick={() => onChange(chosen.includes(o) ? chosen.filter((x) => x !== o) : [...chosen, o])}>{nameOf(o)}</button>
        ))}
      </span>
    </div>
  );
}

/**
 * A layout of laps chosen from those the runs follow, and how a run follows it: the same laps
 * (identical) or the same reps in any layout (similar).
 */
function LayoutField({ label, value, layouts, any, onChange }: { label: string; value: LayoutFilter | null; layouts: FoundLayout[]; any?: boolean; onChange: (v: LayoutFilter | null) => void }) {
  const key = value ? patternKey(value.laps) : '';
  // The layout of a segment kept from before stays offered, though no run follows it now.
  const listed = value && !layouts.some((l) => patternKey(l.laps) === key) ? [{ laps: value.laps, runs: 0, similar: 0 }, ...layouts] : layouts;
  const chosen = listed.find((l) => patternKey(l.laps) === key);
  const runsOf = (n: number) => tn(n, '{n} run', '{n} runs');
  return (
    <>
      <label className="field">
        <span>{label}</span>
        <select className="select small" aria-label={label} value={key} onChange={(e) => { const l = listed.find((x) => patternKey(x.laps) === e.target.value); onChange(l ? { laps: l.laps, match: value?.match ?? 'identical' } : null); }}>
          {any && <option value="">{t('Any layout')}</option>}
          {listed.map((l) => <option key={patternKey(l.laps)} value={patternKey(l.laps)}>{l.runs ? `${patternName(l.laps, SHOWN_WORDS)} (${runsOf(l.runs)})` : patternName(l.laps, SHOWN_WORDS)}</option>)}
        </select>
      </label>
      {value && (
        <div className="field">
          <span>{t('Runs that follow it')}</span>
          <div className="segmented" role="radiogroup" aria-label={t('{label}: runs that follow it', { label })}>
            {([['identical', t('Identical layout')], ['similar', t('The same reps: {reps}', { reps: repsName(value.laps, SHOWN_WORDS) })]] as const).map(([m, l]) => {
              const n = chosen?.runs ? (m === 'identical' ? chosen.runs : chosen.similar) : null;
              const on = (value.match ?? 'identical') === m;
              return <button key={m} type="button" role="radio" aria-checked={on} className={on ? 'on' : ''} title={m === 'identical' ? t('The same laps from the warm-up to the cool-down') : t('As many reps, as long; any warm-up, recoveries and cool-down')} onClick={() => onChange({ ...value, match: m })}>{l}{n !== null && <span className="muted"> · {runsOf(n)}</span>}</button>;
            })}
          </div>
        </div>
      )}
    </>
  );
}



export interface BuilderState {
  rule: Rule;
  name: string;
  /** segments the rule selects now; null while they are counted */
  segments: number | null;
}

/**
 * The segment editor (requirement "Blocks defined in Analysis"), one screen: a segment is an aggregation of the facts of OLAP
 * (the runner's "segment - to jest poprostu agregacja na poziomie olapa", after "uprosc mi to tworzenie segmentu"): its level
 * (the whole run, each lap, the reps of a layout, the fastest stretch of a length), the filter (the period, any dimension of the
 * runs, any measure of the segment) and the aggregation (the statistic of each, the fastest one of a run or every one); the
 * segments it selects are counted and listed as it changes.
 */
export function RuleBuilder({ initial, initialName, options, handle, footer, tolerances = RULE_TOLERANCES }: {
  initial?: Rule; initialName?: string; options: BuilderOptions; handle: FileSystemDirectoryHandle;
  footer: (s: BuilderState) => ReactNode;
  /** the matching checks the segments are counted with */
  tolerances?: Tolerances;
}) {
  // The builder follows a change of the language.
  useLocale();
  const [rule, setRule] = useState<Rule>(initial ?? ruleOf({ type: 'fastest', kind: 'time', target: 300 }));
  /** the stretch taken from a run (a route, a profile, the main effort): offered beside the others */
  const [reference] = useState(() => (initial && (REFERENCE_SHAPES as readonly string[]).includes(initial.shape.type) ? initial.shape : null));
  /** the length of the laps a workout set up, from the block as it opened */
  const [planned] = useState(() => (initial?.shape.type === 'lap' ? initial.shape.planned ?? null : null));
  // The name as kept: one the app made stays in English in the data folder and shows in the language in use.
  const [name, setName] = useState(initialName ?? '');
  const [named, setNamed] = useState(!!initialName && initialName !== (initial ? ruleName(initial) : ''));
  /** true once the runner typed in the name */
  const [typed, setTyped] = useState(false);
  const [preset, setPreset] = useState<PeriodPreset | null>(rule.runs.dateFrom === null && rule.runs.dateTo === null ? 'all' : null);
  const [found, setFound] = useState<BlockInstance[] | null>(null);
  /** the conditions added, shown though nothing is set in them yet */
  const [added, setAdded] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const runs = (p: Partial<RunFilter>) => setRule((r) => ({ ...r, runs: { ...r.runs, ...p } }));
  const cond = (p: Partial<Conditions>) => setRule((r) => ({ ...r, conditions: { ...r.conditions, ...p } }));
  // Any other metric of the folder's runs (requirement "Every metric offered everywhere").
  const known = useMetrics();
  const otherMetrics = known.blockKeys.filter((k) => k !== 'speed' && k !== 'heartRate' && ofMoment(k));
  /** Sets the level, the pick that fits it with it. */
  const setShapeTo = (shape: RuleShape, runsPatch: Partial<RunFilter> = {}) => setRule((r) => ({ ...r, shape, runs: { ...r.runs, ...runsPatch }, pick: r.shape.type === shape.type ? r.pick : shape.type === 'fastest' ? 'best' : 'all' }));
  const shownNameText = named ? (typed || !initial ? name : shownName(name, initial)) : ruleName(rule, SHOWN_WORDS);
  const effectiveName = named ? name : ruleName(rule);
  const code = useMemo(() => JSON.stringify(rule), [rule]);
  // The checks count by their values only.
  const tolKey = JSON.stringify(tolerances);

  // The segments the rule selects, counted in the worker a moment after the last change.
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    setFound(null);
    setError(null);
    // i18n-ignore: the preview's id and name, never shown
    const def: BlockDefinition = { id: 'preview', name: 'preview', origin: 'manual', status: 'active', createdAt: '', params: { type: 'rule', ...(JSON.parse(code) as Rule) }, tolerances: JSON.parse(tolKey) as Tolerances };
    const timer = setTimeout(() => {
      instancesInWorker([def], handle, undefined, controller.signal)
        .then((r) => live && setFound(r.preview ?? []))
        .catch((e) => live && (e as Error).name !== 'AbortError' && setError(e instanceof Error ? e.message : String(e)));
    }, 350);
    return () => { live = false; clearTimeout(timer); controller.abort(); };
  }, [code, handle, tolKey]);

  const accepted = found?.filter((i) => i.status === 'accepted') ?? [];
  const leftOut = (found?.length ?? 0) - accepted.length;
  const inRuns = new Set(accepted.map((i) => i.runId)).size;
  const c = rule.conditions;
  const f = rule.runs;
  const shape = rule.shape;

  // The level (what one segment is): the whole run, each lap, the reps of a layout of laps, the fastest stretch of a length.
  const layout: LayoutFilter | null = shape.type === 'pattern' ? { laps: shape.laps, match: shape.match ?? 'identical' } : null;
  const setReps = (v: LayoutFilter | null) => { if (v) setShapeTo({ type: 'pattern', laps: v.laps, tolerance: 0.03, match: v.match }, { layout: undefined }); };
  // The layout of laps is chosen once, with the runs (the runner's "uklad musi byc w punkcie 1 biegi ... po co tutaj powtarzac"): the
  // reps are those of the layout the runs are chosen by, and are offered once one is.
  const runsLayout: LayoutFilter | null = layout ?? f.layout ?? null;
  const repsLayout = runsLayout;
  // Two levels (the runner's "1. caly bieg 2. czesc biegu - i w srodku dystans i czas, a pozniej najszybszy czy kazdy"): the whole
  // run, or a part of it; which part is chosen under it: a stretch of a length, a lap or the reps of a layout of laps.
  const PARTS: [string, string, RuleShape | null][] = [
    ...(reference && reference.type !== 'pattern' ? [['ref', shapeName(reference), reference] as [string, string, RuleShape]] : []),
    ['fastest', t('A length'), shape.type === 'fastest' ? shape : { type: 'fastest', kind: 'time', target: 300 }],
    ['lap', t('Laps'), planned ? { type: 'lap', planned } : { type: 'lap' }],
    ['reps', t('The reps'), repsLayout ? { type: 'pattern', laps: repsLayout.laps, tolerance: 0.03, match: repsLayout.match } : null],
    // A part by its position in the run, the same stretch of each run (the runner's "czas biegu od 14:00 minuty do 18:19").
    ['span', t('From–to'), shape.type === 'span' ? shape : { type: 'span', kind: 'time', from: 0, to: 1200 }],
    // As long as a range is held (the runner's "dopoki trzymam zakres": a tempo run's stretch, however long): every unbroken stretch
    // in which the conditions checked at every moment hold, of a least length.
    ['steady', t('While a range is held'), shape.type === 'steady' ? shape : { type: 'steady', minDuration: 600 }],
  ];
  const partKey = shape.type === 'pattern' ? 'reps' : shape.type === 'lap' || shape.type === 'fastest' || shape.type === 'steady' || shape.type === 'span' ? shape.type : 'ref';
  const whole = shape.type === 'run';
  const LEVELS: [string, string, string, RuleShape][] = [
    ['run', t('Whole run'), t('one segment a run'), { type: 'run' }],
    ['part', t('Part of the run'), t('a stretch of a length, a lap or the reps'), whole ? PARTS.find(([k]) => k === 'fastest')![2]! : shape],
  ];
  const levelKey = whole ? 'run' : partKey;
  /** A position in the run as typed, in minutes or in the distance unit, and back (s, m). */
  // A time into the run as m:ss (a plain number is minutes), a distance in the unit in use.
  const placeText = (kind: 'time' | 'distance', v: number) => (kind === 'time' ? minSec(v) : num(+toDistance(v).toFixed(2)));
  const placeParse = (kind: 'time' | 'distance', x: string) => (kind === 'time' ? parseClock(x) : parseNum(x, fromDistance(1)));
  // The reps' layout is the level's; leaving the reps, it filters the runs, as a layout the runs were filtered by.
  const chooseLevel = (s2: RuleShape) => setShapeTo(s2, s2.type === 'pattern' ? { layout: undefined } : layout ? { layout } : {});

  // The dimensions (lib/blocks/dimensions; the runner's kinds of tag in their place, the layout of laps the runs follow, the
  // position in the run), all listed by their group, each with its choice: the runner's "w popupie tworzenia segmentu chce miec
  // liste dimensions .. i opcji jak agregowac measurres". One a kept segment checks shows though no run offers it now.
  const kindOf = (d: Dimension) => (d.key.startsWith(TAG) ? options.kinds?.find((k) => TAG + k.id === d.key) : undefined);
  const membersOf = (d: Dimension): string[] => [...(d.members ?? kindOf(d)?.values ?? ({ workoutType: options.workoutTypes, techniqueCue: options.techniqueCues, shoes: options.shoes, heartRateSource: options.heartRateSources, device: options.devices, year: options.years ?? [] } as Record<string, string[]>)[d.key] ?? [])];
  const labelOf = (d: Dimension) => kindOf(d)?.name ?? options.kindNames?.[d.key] ?? t(d.name);
  const offeredOf = (d: Dimension) => (d.filterOnly ? false : d.kind === 'members' ? membersOf(d).length > 0 : (options.ranges ?? []).includes(d.key));
  const setPredicate = (d: Dimension, p: Predicate | null) => setRule((r) => ({ ...r, runs: withPredicate(r.runs, d, p) }));
  const dims = dimensionsWith([...new Set([...(options.kinds ?? []).map((k) => k.id), ...Object.keys(f.by).filter((k) => k.startsWith(TAG)).map((k) => k.slice(TAG.length))])]).filter((d) => offeredOf(d) || isSet(predicateOf(f, d)));
  const layoutOffered = options.layouts.length > 0 || !!runsLayout;
  /** Sets the layout the runs follow, or takes it away; the reps follow it (without one, the laps are left). */
  const setLayout = (v: LayoutFilter | null) => {
    // The reps were asked for before a layout was chosen: chosen now, the segment is its reps.
    if (v && wantReps && shape.type !== 'pattern') { setWantReps(false); setReps(v); return; }
    if (shape.type === 'pattern') { if (v) setReps(v); else setShapeTo(planned ? { type: 'lap', planned } : { type: 'lap' }, { layout: undefined }); }
    else runs({ layout: v ?? undefined });
  };
  /** the position in the run, for a segment that is not the run or a part of it */
  const placeShown = shape.type !== 'run' && shape.type !== 'span';
  const setBounds = (k: string, b: Bounds, st: Stat = 'avg') => setRule((r) => ({ ...r, conditions: withBounds(r.conditions, k, b, st) }));

  // The measures (requirement "Segment conditions on any metric"), all listed: each aggregated its own way (the value of a
  // segment, and what its range checks), a range, and the range at every moment (each 10 s window) when asked.
  const metricRows = [...new Set(['speed', 'heartRate', ...otherMetrics, ...c.measures.filter((m) => m.on !== 'total').map((m) => m.metric)])];
  const metricTitle = (m: string) => known.view(m).title;
  // i18n-ignore: the keys of the rows, not texts
  const avgKey = (m: string) => `${m}|avg`;
  // i18n-ignore: the keys of the rows, not texts
  const everyKey = (m: string) => `${m}|every`;
  /** a measure's aggregation: its range's, else its own, else the rule's */
  const aggOf = (m: string): Stat => { const fl = filterOf(c, avgKey(m)); return isBound(fl) ? fl.stat : rule.stats?.[m] ?? rule.stat; };
  const setAgg = (m: string, st: Stat) => setRule((r) => {
    const stats = { ...r.stats };
    if (st === r.stat) delete stats[m]; else stats[m] = st;
    const fl = filterOf(r.conditions, avgKey(m));
    const { stats: _old, ...rest } = r;
    return { ...rest, conditions: isBound(fl) ? withBounds(r.conditions, avgKey(m), fl, st) : r.conditions, ...(Object.keys(stats).length ? { stats } : {}) };
  });
  /** the default aggregation, of every measure not given its own */
  const setDefaultAgg = (st: Stat) => setRule((r) => {
    const stats = Object.fromEntries(Object.entries(r.stats ?? {}).filter(([, v]) => v !== st));
    const { stats: _old, ...rest } = r;
    return { ...rest, stat: st, ...(Object.keys(stats).length ? { stats } : {}) };
  });
  const periodKey = preset ?? 'custom';
  const statOptions = STATS.map((st) => <option key={st} value={st}>{t(STAT_LABEL[st])}</option>);
  const statHelp = t("The average over the moving samples; the median, minimum or maximum over the effort's 10 s windows");
  /** A dimension's choice: a text, pills of members, or a range in its unit. */
  const dimension = (d: Dimension) => {
    const label = labelOf(d);
    const p = predicateOf(f, d);
    return (
      <div className="olap-row">
        {d.kind === 'text'
          ? <label className="field"><span>{label}</span><input aria-label={label} placeholder={t('e.g. COROS test')} value={p && 'contains' in p ? p.contains : ''} onChange={(e) => setPredicate(d, { contains: e.target.value })} /></label>
          : d.kind === 'members'
            ? <Picks label={label} options={membersOf(d)} chosen={p && 'in' in p ? p.in : []} nameOf={d.member ? (v) => t(d.member!(v)) : undefined} onChange={(v) => setPredicate(d, { in: v })} />
            : <Range label={label} names={[t('{metric} from', { metric: label }), t('{metric} to', { metric: label })]} unit={d.unit?.() ?? ''}
              from={p && 'min' in p ? p.min : null} to={p && 'max' in p ? p.max : null} show={d.pace ? paceText : (v) => num(+v.toFixed(1))} parse={d.pace ? parsePace : (t) => parseNum(t)}
              onChange={(a, b) => setPredicate(d, { min: a, max: b })} />}
      </div>
    );
  };

  // The chips (the runner's "tak" to a pivot table's field list as chips): only what is set shows, each opening its choice below
  // the chips; the fields to add listed by their names, the dimensions by their group, the measures, with a search.
  const [open, setOpen] = useState<string | null>(null);
  /** true once the reps were asked for with no layout of laps chosen yet: the layout's choice is open in step 1 */
  const [wantReps, setWantReps] = useState(false);
  /** the section whose list of conditions to add is open */
  const [adding, setAdding] = useState<'runs' | 'segment' | null>(null);
  const [search, setSearch] = useState('');
  const unitText = (u: string) => (u ? ` ${u}` : '');
  /** "70–72 kg", "from 150 bpm", "to 10 min"; "…" with no bound yet. */
  const rangeWords = (min: number | null, max: number | null, show: (v: number) => string, unit: string) =>
    min !== null && max !== null ? `${show(min)}–${show(max)}${unitText(unit)}` : min !== null ? t('from {value}', { value: `${show(min)}${unitText(unit)}` }) : max !== null ? t('to {value}', { value: `${show(max)}${unitText(unit)}` }) : '…';
  /** A measure's unit, and its values as typed and read back (a pace as m:ss in the units chosen). */
  const measureFormat = (m: string) => {
    const v = known.view(m);
    const pace = !!v.invert;
    return { unit: pace ? paceUnit() : v.unit, show: pace ? paceText : (x: number) => num(+x.toFixed(2)), parse: pace ? parsePace : (x: string) => parseNum(x) };
  };
  const placeFormat = (k: string) => {
    const kind = k === 'inRunTime' || k === 'duration' ? 'time' : 'distance';
    return { unit: kind === 'time' ? 'min' : distanceUnit(), show: (v: number) => placeText(kind, v), parse: (x: string) => placeParse(kind, x) };
  };
  const BOUNDED: Record<string, () => string> = {
    inRunTime: () => t('Time into the run'), inRunDistance: () => t('Distance into the run'), distance: () => t('Distance'), duration: () => t('Duration'),
  };
  const isMeasureKey = (k: string) => k.endsWith('|avg') || k.endsWith('|every');
  const dimOfKey = (k: string) => dims.find((d) => d.key === k);
  /** Whether a chip's condition is set (the period: other than every run). */
  const isOn = (k: string): boolean => {
    if (k === 'period') return preset !== 'all';
    if (k === 'layout') return !!runsLayout;
    if (k === 'start') return c.start !== 'any';
    if (isMeasureKey(k) || BOUNDED[k]) return isBound(boundsOf(c, k));
    const d = dimOfKey(k);
    return !!d && isSet(predicateOf(f, d));
  };
  /** The chips of a section, in a fixed order: those set, those just added and the one open. */
  const shownKeys = (keys: string[]) => keys.filter((k) => isOn(k) || added.includes(k) || open === k);
  /** Which runs: the date, then the dimensions of the runs, the layout of laps they follow. */
  const runKeys = shownKeys(['period', ...dims.filter((d) => d.group === 'time').map((d) => d.key), ...dims.filter((d) => d.group !== 'time').map((d) => d.key), 'layout']);
  /** Which of the segments found count: where they lie in the run, and their measures. */
  const segmentKeys = shownKeys(['inRunTime', 'inRunDistance', ...metricRows.flatMap((m) => [avgKey(m), everyKey(m)]), 'distance', 'duration', 'start']);
  const chipName = (k: string): string => {
    if (k === 'period') return t('Date');
    if (k === 'layout') return t('Layout of laps');
    if (k === 'start') return t('Start of the effort');
    if (BOUNDED[k]) return BOUNDED[k]();
    if (isMeasureKey(k)) return metricTitle(k.split('|')[0]);
    const d = dimOfKey(k);
    return d ? labelOf(d) : k;
  };
  /** A chip's words: its name and what it is set to. */
  const chipText = (k: string): string => {
    const name = chipName(k);
    if (k === 'period') return `${name}: ${preset === 'all' ? '…' : preset ? t(PRESET_LABEL[preset]) : f.dateFrom || f.dateTo ? `${f.dateFrom ? date(f.dateFrom) : '…'} – ${f.dateTo ? date(f.dateTo) : '…'}` : '…'}`;
    // The same reps in any layout said as such, not as the layout the reps were taken from.
    if (k === 'layout') return runsLayout ? `${name}: ${runsLayout.match === 'similar' ? t('any, with {reps}', { reps: repsName(runsLayout.laps, SHOWN_WORDS) }) : patternName(runsLayout.laps, SHOWN_WORDS)}` : `${name}: …`;
    if (k === 'start') return `${name}: ${c.start === 'standing' ? t('standing (right after a stop)') : c.start === 'flying' ? t('flying (on the move)') : '…'}`;
    if (BOUNDED[k]) { const b = boundsOf(c, k); const fm = placeFormat(k); return `${name} ${rangeWords(b.min, b.max, fm.show, fm.unit)}`; }
    if (isMeasureKey(k)) {
      const m = k.split('|')[0];
      const fl = filterOf(c, k);
      const fm = measureFormat(m);
      const how = k.endsWith('|every') ? t('every 10 s') : fl.stat !== 'avg' && isBound(fl) ? t(STAT_LABEL[fl.stat]) : aggOf(m) !== 'avg' ? t(STAT_LABEL[aggOf(m)]) : '';
      return `${name}${how ? ` ${how}` : ''} ${rangeWords(fl.min, fl.max, fm.show, fm.unit)}`;
    }
    const d = dimOfKey(k);
    if (!d) return name;
    const p = predicateOf(f, d);
    if (!p || !isSet(p)) return `${name}: …`;
    if ('contains' in p) return `${name}: “${p.contains.trim()}”`;
    if ('in' in p) return `${name}: ${p.in.map((v) => (d.member ? t(d.member(v)) : v)).join(', ')}`;
    return `${name} ${rangeWords(p.min, p.max, d.pace ? paceText : (v) => num(+v.toFixed(1)), d.unit?.() ?? '')}`;
  };
  /** Takes a chip's condition away. */
  const clear = (k: string) => {
    if (k === 'period') { setPreset('all'); runs(presetDates('all')); }
    else if (k === 'layout') setLayout(null);
    else if (k === 'start') cond({ start: 'any' });
    else if (isMeasureKey(k) || BOUNDED[k]) setBounds(k, NO_BOUNDS);
    else { const d = dimOfKey(k); if (d) setPredicate(d, null); }
    setAdded((a) => a.filter((x) => x !== k));
    if (open === k) setOpen(null);
  };
  /** Opens a chip's choice; the chips added and left empty go, and so does the list of what to add. */
  const openChip = (k: string | null) => {
    setAdded((a) => a.filter((x) => x === k || isOn(x)));
    setOpen(k);
    setAdding(null);
  };
  const addChip = (k: string) => { setAdded((a) => (a.includes(k) ? a : [...a, k])); openChip(k); };
  /** Opens the list of what a section can add (one list at a time, no chip open beside it). */
  const toggleAdding = (which: 'runs' | 'segment') => { const next = adding === which ? null : which; openChip(null); setSearch(''); setAdding(next); };
  /** The measures whose value is not the statistic of the rest (a condition on a measure sets it: More options lists them). */
  const valueKeys = metricRows.filter((m) => (rule.stats?.[m] ?? rule.stat) !== rule.stat);
  const matches = (name: string) => !search.trim() || name.toLowerCase().includes(search.trim().toLowerCase());
  const unused = (k: string) => !isOn(k) && !added.includes(k);
  // What the runs can be chosen by, each offered once and only while it is not set: the dimensions by their group (what is no
  // dimension is not offered: lib/blocks/dimensions' filterOnly). The year is a period of dates (the Date's list holds the years),
  // so it is not offered beside the Date.
  const attributes = (g: Dimension['group']) => dims.filter((d) => d.group === g && !d.filterOnly && d.key !== 'year').map((d): [string, string, string?] => [d.key, labelOf(d), d.kind === 'members' && !d.members ? String(membersOf(d).length) : undefined]);
  const runGroups: [string, [string, string, string?][]][] = [
    [t(GROUP_WORDS.time), [['period', t('Date')], ...attributes('time')]],
    [t(GROUP_WORDS.training), [...attributes('training'), ...(layoutOffered ? [['layout', t('Layout of laps'), String(options.layouts.length)] as [string, string, string]] : [])]],
    ...(['gear', 'conditions', 'athlete'] as const).map((g): [string, [string, string, string?][]] => [t(GROUP_WORDS[g]), attributes(g)]),
  ];
  // What a segment can be checked for: a measure once (how it is checked is chosen in it), its length where the level does not
  // set it, and where it lies in the run for a segment that is not the run or a part of it.
  const segmentGroups: [string, [string, string, string?][]][] = [
    [t('Measures'), metricRows.filter((m) => unused(everyKey(m))).map((m): [string, string] => [avgKey(m), metricTitle(m)])],
    ...(shape.type !== 'fastest' && shape.type !== 'span' ? [[t('Length'), [['distance', t('Distance')], ['duration', t('Duration')]]] as [string, [string, string][]]] : []),
    ...(placeShown ? [[t('Position in the run'), [['inRunTime', t('Time into the run')], ['inRunDistance', t('Distance into the run')]]] as [string, [string, string][]]] : []),
    ...(shape.type !== 'run' ? [[t('Start'), [['start', t('Start of the effort')]]] as [string, [string, string][]]] : []),
  ];
  const fieldButton = ([k, name, count]: [string, string, string?]) => (
    <button key={k} type="button" className="field-chip" onClick={() => addChip(k)}>
      {name}{count && <span className="muted small"> {count}</span>}
    </button>
  );
  /** Moves a measure's range between its value (the statistic chosen) and every moment (each 10 s window). */
  const setHow = (k: string, how: string) => {
    const m = k.split('|')[0];
    const every = k.endsWith('|every');
    if (how !== 'every' && !every) { setAgg(m, how as Stat); return; }
    const to = how === 'every' ? everyKey(m) : avgKey(m);
    if (to !== k) {
      setRule((r) => ({ ...r, conditions: withBounds(withBounds(r.conditions, k, NO_BOUNDS), to, boundsOf(r.conditions, k), how === 'every' ? 'avg' : (how as Stat)) }));
      setAdded((a) => [...a.filter((x) => x !== k && x !== to), to]);
      setOpen(to);
    }
    if (how !== 'every') setAgg(m, how as Stat);
  };
  /** The choice of the chip open, below the chips. */
  const panel = (k: string) => {
    if (k === 'period') return (
      <label className="field">
        <span>{t('Date')}</span>
        <span className="range">
          {/* A year of the runs is its dates: chosen here, it fills them in. */}
          <select className="select small" aria-label={t('Date')} value={periodKey} onChange={(e) => {
            const p = e.target.value;
            if (p === 'custom') setPreset(null);
            else if (p.startsWith('y:')) { setPreset(null); runs({ dateFrom: `${p.slice(2)}-01-01`, dateTo: `${p.slice(2)}-12-31` }); }
            else { setPreset(p as PeriodPreset); runs(presetDates(p as PeriodPreset)); }
          }}>
            {preset === 'all' && <option value="all">{t('Choose…')}</option>}
            {PERIOD_PRESETS.filter((p) => p !== 'all').map((p) => <option key={p} value={p}>{t(PRESET_LABEL[p])}</option>)}
            {(options.years ?? []).map((y) => <option key={y} value={`y:${y}`}>{y}</option>)}
            <option value="custom">{t('Dates…')}</option>
          </select>
          {periodKey === 'custom' && <>
            <input type="date" aria-label={t('From')} value={f.dateFrom ?? ''} onChange={(e) => runs({ dateFrom: e.target.value || null })} />
            <span className="muted">–</span>
            <input type="date" aria-label={t('To')} value={f.dateTo ?? ''} onChange={(e) => runs({ dateTo: e.target.value || null })} />
          </>}
        </span>
      </label>
    );
    if (k === 'start') return (
      <div className="field">
        <span>{t('Start of the effort')}</span>
        <div className="segmented" role="radiogroup" aria-label={t('Start of the effort')}>
          {([['standing', t('standing (right after a stop)')], ['flying', t('flying (on the move)')]] as const).map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={c.start === v} className={c.start === v ? 'on' : ''} onClick={() => cond({ start: v })}>{l}</button>)}
        </div>
      </div>
    );
    if (k === 'layout') return <LayoutField label={t('Layout of laps')} value={runsLayout} layouts={options.layouts} any onChange={setLayout} />;
    if (BOUNDED[k]) {
      const b = boundsOf(c, k);
      const fm = placeFormat(k);
      const name = BOUNDED[k]();
      return <Range label={name} names={[t('{metric} from', { metric: name }), t('{metric} to', { metric: name })]} unit={fm.unit} from={b.min} to={b.max} show={fm.show} parse={fm.parse} onChange={(a, z) => setBounds(k, { min: a, max: z })} />;
    }
    if (isMeasureKey(k)) {
      const m = k.split('|')[0];
      const every = k.endsWith('|every');
      const name = metricTitle(m);
      const fm = measureFormat(m);
      const b = boundsOf(c, k);
      const agg = aggOf(m);
      // One condition a measure, checked one way: on its value (the statistic chosen, which is then the segment's value of it) or
      // in every 10 s window. A segment kept with both shows both, each its own.
      const both = isBound(boundsOf(c, every ? avgKey(m) : everyKey(m)));
      const label = t('{metric}: how it is checked', { metric: name });
      return (
        <>
          <label className="field">
            <span>{t('Checked on')}</span>
            <select className="select small" title={statHelp} aria-label={label} value={every ? 'every' : agg} onChange={(e) => setHow(k, e.target.value)}>
              {(!every || !both) && STATS.map((st) => <option key={st} value={st}>{t('its {stat}', { stat: t(STAT_LABEL[st]) })}</option>)}
              {(every || !both) && <option value="every">{t('every moment (each 10 s)')}</option>}
            </select>
          </label>
          <Range key={`${k}|${agg}`} label={name} names={every ? [t('{metric} always from', { metric: name }), t('{metric} always to', { metric: name })] : [t('{metric} from', { metric: name }), t('{metric} to', { metric: name })]}
            unit={fm.unit} from={b.min} to={b.max} show={fm.show} parse={fm.parse} onChange={(a, z) => setBounds(k, { min: a, max: z }, every ? 'avg' : agg)} />
        </>
      );
    }
    const d = dimOfKey(k);
    if (!d) return null;
    return <>{dimension(d)}{d.key.startsWith('measured:') && <p className="muted small builder-note">{t('As the Log held it on the day of the run.')}</p>}</>;
  };
  /** A section of conditions: its chips (only what is set), one button that lists what can be added, and the choice of the chip open. */
  const chipBody = (which: 'runs' | 'segment', title: string, keys: string[], none: string, groups: [string, [string, string, string?][]][], note?: ReactNode) => {
    const offered = groups.map(([g, list]): [string, [string, string, string?][]] => [g, list.filter(([k, name]) => unused(k) && matches(name))]).filter(([, list]) => list.length);
    return (
      <div className="olap-chips">
        <div className="chip-line">
          {keys.length === 0 && <span className="muted small">{none}</span>}
          {keys.map((k) => (
            <span key={k} className={`chip${open === k ? ' open' : ''}${isOn(k) ? '' : ' unset'}`}>
              <button type="button" className="chip-body" aria-expanded={open === k} onClick={() => openChip(open === k ? null : k)}>{chipText(k)}</button>
              <button type="button" className="chip-remove" aria-label={t('Remove {name}', { name: chipName(k) })} onClick={() => clear(k)}>×</button>
            </span>
          ))}
          <button type="button" className={`field-chip add${adding === which ? ' on' : ''}`} aria-expanded={adding === which} onClick={() => toggleAdding(which)}>{t('+ Add a condition')}</button>
        </div>
        {adding === which && (
          <div className="chip-panel add-menu" role="group" aria-label={t('{section}: conditions to add', { section: title })}>
            <input className="input small" type="search" autoFocus aria-label={t('Search')} placeholder={t('Search…')} value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="field-list">
              {offered.map(([g, list]) => <div key={g} className="field-group"><span className="field-group-name">{g}</span><span className="field-chips">{list.map(fieldButton)}</span></div>)}
              {offered.length === 0 && <span className="muted small">{t('Nothing more to add')}</span>}
            </div>
            {note}
          </div>
        )}
        {open && keys.includes(open) && (
          <div className="chip-panel" role="group" aria-label={chipName(open)}>
            {panel(open)}
            <button type="button" className="btn small" onClick={() => openChip(null)}>{t('Done')}</button>
          </div>
        )}
      </div>
    );
  };
  /** true when a range is set to hold at every moment (what a stretch "while a range is held" is cut by) */
  const holds = c.measures.some((m) => m.on === 'every' && (m.min !== null || m.max !== null));
  /** How many of a run: the fastest one or every one, asked where a run has several (stretches of a length, laps, reps); from–to is one. */
  const pickShown = shape.type === 'fastest' || shape.type === 'lap' || shape.type === 'pattern' || shape.type === 'steady' || levelKey === 'ref';

  return (
    <div className="builder olap">
      {/* The runs first, then what is taken of each (the runner's "zmien kolejnosc .. 1. to biegi 2. segment"). */}
      <section className="builder-section" aria-label={t('Runs')}>
        <h3 className="builder-title"><span className="step-no">1</span>{t('Runs')}<span className="step-hint">{t('which runs are looked at')}</span></h3>
        <div className="segment-conditions">
          <span className="segment-conditions-head">{t('Conditions')}</span>
          {chipBody('runs', t('Runs'), runKeys, t('every run'), runGroups,
            // What a comparison splits by is left out of the segment (the runner's choice of a hint): one segment, split in Compare.
            <p className="muted small builder-note">{t('To compare by a dimension (shoes, weight, the hour …), leave it out here and split the segment by it in Compare.')}</p>)}
        </div>
      </section>
      <section className="builder-section" aria-label={t('Segment')}>
        <h3 className="builder-title"><span className="step-no">2</span>{t('Segment')}<span className="step-hint">{t('what is taken of each run')}</span></h3>
        <div className="level-cards" role="radiogroup" aria-label={t('Segment')}>
          {LEVELS.map(([k, l, hint, s2]) => {
            const on = (k === 'run') === whole;
            return (
              <button key={k} type="button" role="radio" aria-label={l} aria-checked={on} className={`level-card${on ? ' on' : ''}`} onClick={() => !on && chooseLevel(s2)}>
                <span className={`level-glyph ${k}`} aria-hidden="true"><i /></span>
                <span className="level-text"><span className="level-name">{l}</span><span className="level-hint">{hint}</span></span>
              </button>
            );
          })}
        </div>
        {!whole && (
          <div className="field">
            <span>{t('Which part')}</span>
            <div className="segmented wrap" role="radiogroup" aria-label={t('Which part')}>
              {PARTS.map(([k, l, s2]) => {
                // The reps with no layout chosen: the click opens the layout's choice with the runs (step 1); with no run of a layout, they are off.
                const ask = k === 'reps' && !s2 && options.layouts.length > 0;
                return <button key={k} type="button" role="radio" aria-checked={partKey === k} className={`${partKey === k ? 'on' : ''}${ask && wantReps ? ' wanted' : ''}`} disabled={!s2 && !ask} title={k === 'reps' && !s2 ? (ask ? t('The reps: choose a layout of laps for the runs in step 1 first.') : t('No run follows a layout of laps yet')) : undefined} onClick={() => { if (ask) { setWantReps(true); addChip('layout'); } else if (s2 && partKey !== k) { setWantReps(false); chooseLevel(s2); if (k === 'steady' && !holds) addChip(everyKey('speed')); } }}>{l}</button>;
              })}
            </div>
          </div>
        )}
        {shape.type === 'span' && (
          <div className="field">
            <span>{t('From–to')}</span>
            <span className="range">
              <input key={`${shape.kind}-from`} aria-label={t('Part of the run from')} placeholder={shape.kind === 'time' ? t('m:ss') : '0'} defaultValue={placeText(shape.kind, shape.from)} style={{ width: 64 }}
                onChange={(e) => { const v = placeParse(shape.kind, e.target.value) ?? 0; if (shape.to === null || v < shape.to) chooseLevel({ ...shape, from: v }); }} />
              <span className="muted">–</span>
              <input key={`${shape.kind}-to`} aria-label={t('Part of the run to')} placeholder={t('the end')} defaultValue={shape.to === null ? '' : placeText(shape.kind, shape.to)} style={{ width: 64 }}
                onChange={(e) => { const v = placeParse(shape.kind, e.target.value); if (v === null || v > shape.from) chooseLevel({ ...shape, to: v }); }} />
              <select className="select small" aria-label={t('Part of the run in')} value={shape.kind} onChange={(e) => chooseLevel(e.target.value === 'time' ? { type: 'span', kind: 'time', from: 0, to: 1200 } : { type: 'span', kind: 'distance', from: 0, to: fromDistance(5) })}>
                <option value="time">min</option>
                <option value="distance">{distanceUnit()}</option>
              </select>
            </span>
          </div>
        )}
        {shape.type === 'fastest' && (
          <div className="field picks">
            <span>{t('Length')}</span>
            <span className="length-row" role="group" aria-label={t('Length')}>
              <span className="segmented" role="radiogroup" aria-label={t('Length unit')}>
                {(['time', 'distance'] as const).map((kind) => <button key={kind} type="button" role="radio" aria-checked={shape.kind === kind} className={shape.kind === kind ? 'on' : ''} onClick={() => shape.kind !== kind && chooseLevel(kind === 'time' ? { type: 'fastest', kind: 'time', target: 300, effort: shape.effort } : { type: 'fastest', kind: 'distance', target: fromDistance(5), effort: shape.effort })}>{kind === 'time' ? t('time') : t('distance')}</button>)}
              </span>
              {stretchPresets().filter((w) => w.kind === shape.kind).map((w) => { const on = w.target === shape.target; return <button key={stretchLabel(w)} type="button" className={`pill ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => chooseLevel({ type: 'fastest', ...w, effort: shape.effort })}>{stretchLabel(w)}</button>; })}
              <span className="range length-own">
                <input aria-label={t('Length value')} type="number" min={0.1} step="any" value={shape.kind === 'time' ? shape.target / 60 : +toDistance(shape.target).toFixed(3)} onChange={(e) => { const n = Number(e.target.value); if (n > 0) chooseLevel({ type: 'fastest', kind: shape.kind, target: shape.kind === 'time' ? n * 60 : fromDistance(n), effort: shape.effort }); }} />
                <span className="muted small">{shape.kind === 'time' ? 'min' : distanceUnit()}</span>
              </span>
            </span>
          </div>
        )}
        {!whole && !repsLayout && wantReps && <p className="builder-note reps-ask" role="status">{t('The reps: choose a layout of laps for the runs in step 1 first.')}</p>}
        {shape.type === 'steady' && !holds && <p className="builder-note reps-ask" role="status">{t('Set the range to hold in the conditions below: a measure checked at every moment (pace, heart rate …).')}</p>}
        {shape.type === 'lap' && planned && (
          <label className="field check">
            <input type="checkbox" checked={!!shape.planned} onChange={(e) => setShapeTo(e.target.checked ? { type: 'lap', planned } : { type: 'lap' })} />
            <span>{t('Only laps set up as {length}', { length: lengthName(planned.kind, planned.target, SHOWN_WORDS) })} <span className="muted small">{t("(a workout's laps, not auto-laps)")}</span></span>
          </label>
        )}
        {shape.type === 'steady' && (
          <label className="field">
            <span>{t('Kept for at least')}</span>
            <span className="range"><input aria-label={t('Kept for at least')} type="number" min={1} step={1} value={shape.minDuration / 60} onChange={(e) => { const n = Number(e.target.value); if (n > 0) chooseLevel({ type: 'steady', minDuration: n * 60 }); }} style={{ width: 64 }} /><span className="muted small unit">min</span></span>
          </label>
        )}
        {pickShown && (
          <div className="field">
            <span>{t('How many per run')}</span>
            <div className="segmented" role="radiogroup" aria-label={t('How many per run')}>
              {PICKS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={rule.pick === k} className={rule.pick === k ? 'on' : ''} onClick={() => setRule((r) => ({ ...r, pick: k }))}>{t(l)}</button>)}
            </div>
          </div>
        )}
        {/* Its conditions here, as the runs' are with the runs ("warunki segmentu dodaj do segmentu tak samo jak warunki biegu do biegu"). */}
        <div className="segment-conditions">
          <span className="segment-conditions-head">{t('Conditions')}</span>
          {chipBody('segment', t('Segment conditions'), segmentKeys, t('every one found'), segmentGroups)}
        </div>
        {/* The value of a measure: one statistic for all (a measure checked on another, in its condition, keeps that one). */}
        <label className="field">
          <span>{t('Value of each measure')}</span>
          <select className="select small" title={statHelp} aria-label={t('Value of each measure')} value={rule.stat} onChange={(e) => setDefaultAgg(e.target.value as Stat)}>{statOptions}</select>
        </label>
      </section>


      <div className="builder-foot">
        {/* The matches: their count, the runs listed once it is opened. */}
        <details className="preview" aria-live="polite">
          <summary className={`preview-count ${found === null && !error ? 'busy' : accepted.length ? 'ok' : 'none'}`}>
            {error ? t('Could not read the runs: {error}', { error }) : found === null ? t('Looking for efforts…') : tn(accepted.length, '{n} effort {inRuns}', '{n} efforts {inRuns}', { inRuns: tn(inRuns, 'in {n} run', 'in {n} runs') })}
            {leftOut > 0 && <span className="muted"> · {tn(leftOut, '{n} left out', '{n} left out')}</span>}
          </summary>
          {accepted.length > 0 && (
            <ul className="preview-list">
              {[...accepted].sort((a, b) => b.runStart.localeCompare(a.runStart) || a.start - b.start).map((i) => (
                <li key={i.id}><span>{date(i.runStart)}</span><span className="muted">{t('min {from}–{to}', { from: mmss(i.start), to: mmss(i.end) })} · {fmtPace(i.metrics.speed)} {paceUnit()}{i.metrics.heartRate ? ` · ${number(Math.round(i.metrics.heartRate))} bpm` : ''}</span></li>
              ))}
            </ul>
          )}
        </details>
        <label className="foot-name"><span>{t('Name')}</span><input aria-label={t('Name')} value={shownNameText} onChange={(e) => { setName(e.target.value); setNamed(true); setTyped(true); }} /></label>
      <div className="builder-actions">{footer({ rule, name: effectiveName.trim() || ruleName(rule), segments: found === null ? null : accepted.length })}</div>
      </div>
    </div>
  );
}
