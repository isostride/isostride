import { msg } from '@isostride/core/i18n';
import type { IndexedRun } from '@isostride/core/kernel';
import { MEASURED_KINDS, MEASURE_WORDS, measureUnit } from '@isostride/core/settings';
import type { RunFilter } from './types';

/**
 * The dimensions of the runs (ADR "OLAP over flat facts", requirement "Dimensions from one registry";
 * the runner's idea of treating the data as an OLAP cube of measures and dimensions, then of
 * building that model): every way a rule may choose its runs, one entry each. The run filter's test,
 * the editor's conditions, the detection's cache key and the fields that call for it, and the rule's
 * name read this registry, so a new dimension is one entry. A run's value comes from its row of the
 * index alone: what changes over time (the gear, the Log) is resolved into the row by core/context. A
 * rule keeps its predicates in one map by the dimension's key (RunFilter.by).
 */

/** How a run's value of a dimension is tested: a member of a list, a number within a range, a text contained. An empty one is not checked. */
export type Predicate = { in: string[] } | { min: number | null; max: number | null } | { contains: string };

/** The context fields of a run that change after its import (core/context): a rule by them is detected again when they do. */
export type ContextField = 'title' | 'workoutType' | 'techniqueCue' | 'shoes' | 'heartRateSource' | 'tags' | 'measured' | 'form';

export interface Dimension {
  /** "workoutType", "tag:<kind id>", "measured:weight", "weekday" … */
  key: string;
  /** its name, a key of the texts (a kind of tag: the runner's own name, which the editor knows) */
  name: string;
  kind: 'members' | 'range' | 'text';
  /**
   * the dimension it is an attribute of (the runner's correction of what a dimension is, and the review of them that
   * followed): the time of the run, the training, the gear, the conditions, the runner's state on the day of the run
   */
  group: 'time' | 'training' | 'gear' | 'conditions' | 'athlete';
  /**
   * not a dimension (a text searched, a measure of the run, a threshold that sets the zones: the runner objected to such fields
   * offered as dimensions): a rule that checks it still does, nothing offers it to choose or to split by
   */
  filterOnly?: true;
  /** the run's value from its row of the index; null when it has none (and a rule by it does not take the run) */
  of: (r: IndexedRun) => string | number | null;
  /** the context field whose change can change the value; none for what is the run's own from its import */
  field?: ContextField;
  /** fixed members, in their order (the weekdays), and each in words (a key of the texts) */
  members?: readonly string[];
  member?: (v: string) => string;
  /** a range's unit after its values ('' for none); a pace, kept in s/km, shows as m:ss in the units chosen */
  unit?: () => string;
  pace?: boolean;
  /** a range in the rule's name: "{range} laps", "{name} that day {range}"; "{name} {range}" when left out */
  phrase?: string;
}

/** The months of the year, January first, as a rule keeps them: 1 to 12. */
export const MONTH_WORDS = [msg('January'), msg('February'), msg('March'), msg('April'), msg('May'), msg('June'), msg('July'), msg('August'), msg('September'), msg('October'), msg('November'), msg('December')];
// i18n-ignore: the months' keys, not texts
const MONTHS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as const;
/** The values of the Log that set the zones (thresholds, the maximum): the runner's calibration, not the state on a day. */
const THRESHOLDS: readonly string[] = ['maxHr', 'lthr', 'aerobicHr', 'thresholdPace', 'thresholdPower'];

/** The weekdays, Monday first (ISO 8601), as a rule keeps them: 1 to 7. */
export const WEEKDAY_WORDS = [msg('Monday'), msg('Tuesday'), msg('Wednesday'), msg('Thursday'), msg('Friday'), msg('Saturday'), msg('Sunday')];
// i18n-ignore: the weekdays' keys, not texts
const WEEKDAYS = ['1', '2', '3', '4', '5', '6', '7'] as const;

/** The prefix of the key of one of the runner's own kinds of tag. */
// i18n-ignore
export const TAG = 'tag:';

/** A kind of the runner's tags as a dimension (kept in the filter's tags, by kind id). */
export function tagDimension(id: string): Dimension {
  return { key: TAG + id, name: id, kind: 'members', group: 'training', field: 'tags', of: (r) => r.tags?.[id] ?? null };
}

/**
 * The registry, in the order a rule names them (the title, the members, then the ranges; the period
 * between them). The runner's kinds of tag come before the shoes (tagDimension), one each.
 */
export const DIMENSIONS: readonly Dimension[] = [
  { key: 'title', name: msg('Title contains'), kind: 'text', group: 'training', field: 'title', of: (r) => r.title ?? null, filterOnly: true },
  // The run's context as core/context writes it: its value is the row's field of the same name.
  ...([['workoutType', msg('Workout type')], ['techniqueCue', msg('Form focus')], ['shoes', msg('Shoes')], ['heartRateSource', msg('Heart rate from')], ['device', msg('Watch')]] as const)
    .map(([key, name]): Dimension => ({ key, name, kind: 'members', group: key === 'workoutType' || key === 'techniqueCue' ? 'training' : 'gear', field: key === 'device' ? undefined : key, of: (r) => r[key] ?? null })),
  {
    key: 'weekday', name: msg('Weekday'), kind: 'members', group: 'time', of: (r) => String(((new Date(r.startTime).getDay() + 6) % 7) + 1),
    members: WEEKDAYS, member: (v) => WEEKDAY_WORDS[+v - 1] ?? v,
  },
  {
    key: 'laps', name: msg('Laps in the run'), kind: 'range', group: 'training', of: (r) => r.laps, unit: () => '', phrase: msg('{range} laps'), filterOnly: true,
  },
  // The Log on the day of the run (requirement "Runs chosen by a value of the Log"): a kind each.
  ...MEASURED_KINDS.map((k): Dimension => ({
    key: `measured:${k}`, name: MEASURE_WORDS[k], kind: 'range', group: 'athlete', field: 'measured', of: (r) => r.measured?.[k] ?? null,
    unit: () => measureUnit(k), pace: k === 'thresholdPace', phrase: msg('{name} that day {range}'), ...(THRESHOLDS.includes(k) ? { filterOnly: true as const } : {}),
  })),
  { key: 'hour', name: msg('Start hour'), kind: 'range', group: 'time', of: (r) => new Date(r.startTime).getHours(), unit: () => 'h' },
  { key: 'temperature', name: msg('Temperature'), kind: 'range', group: 'conditions', of: (r) => r.temperature ?? null, unit: () => '°C' },
  { key: 'form', name: msg('Form that morning'), kind: 'range', group: 'athlete', field: 'form', of: (r) => r.form ?? null, unit: () => '' },
  // Later in the list, so the rules before them keep their names: the levels of the time above the day, and the load before the run.
  { key: 'year', name: msg('Year'), kind: 'members', group: 'time', of: (r) => String(new Date(r.startTime).getFullYear()) },
  {
    key: 'month', name: msg('Month'), kind: 'members', group: 'time', of: (r) => String(new Date(r.startTime).getMonth() + 1),
    members: MONTHS, member: (v) => MONTH_WORDS[+v - 1] ?? v,
  },
  { key: 'load3', name: msg('Load of the 3 days before'), kind: 'range', group: 'athlete', field: 'form', of: (r) => r.load3 ?? null, unit: () => '' },
  { key: 'load7', name: msg('Load of the 7 days before'), kind: 'range', group: 'athlete', field: 'form', of: (r) => r.load7 ?? null, unit: () => '' },
];

/** A dimension by its key; null for one this version does not know. */
export const dimensionOf = (key: string): Dimension | null => (key.startsWith(TAG) ? tagDimension(key.slice(TAG.length)) : DIMENSIONS.find((d) => d.key === key) ?? null);

/** The registry with the runner's kinds of tag (by id) in their place, before the shoes. */
export const dimensionsWith = (tagIds: string[]): Dimension[] => DIMENSIONS.flatMap((d) => (d.key === 'shoes' ? [...tagIds.map(tagDimension), d] : [d]));

/** True when a run's value meets a predicate; a run without the value does not. */
export function meets(v: string | number | null, p: Predicate): boolean {
  if ('in' in p) return v !== null && v !== '' && p.in.includes(String(v));
  if ('contains' in p) return typeof v === 'string' && v.toLowerCase().includes(p.contains.trim().toLowerCase());
  return typeof v === 'number' && (p.min === null || v >= p.min) && (p.max === null || v <= p.max);
}

/** True when a predicate checks something. */
export const isSet = (p: Predicate | null | undefined): p is Predicate =>
  !!p && ('in' in p ? p.in.length > 0 : 'contains' in p ? p.contains.trim() !== '' : p.min !== null || p.max !== null);

/** A rule's predicate of a dimension; null when it has none. */
export const predicateOf = (f: RunFilter, d: Dimension): Predicate | null => f.by[d.key] ?? null;

/** The filter with a dimension's predicate set, or cleared with null or an empty one. */
export function withPredicate(f: RunFilter, d: Dimension, p: Predicate | null): RunFilter {
  const by = { ...f.by };
  if (isSet(p)) by[d.key] = p; else delete by[d.key];
  return { ...f, by };
}

/** The members a filter keeps of a dimension of members, by the dimension's key: none when it does not choose by it. */
export function membersChosen(f: RunFilter, key: string): string[] {
  const d = dimensionOf(key);
  const p = d ? predicateOf(f, d) : null;
  return p && 'in' in p ? p.in : [];
}

/** The dimensions a rule's filter checks, with their predicates, in the registry's order (the runner's kinds of tag in their place). */
export function predicates(f: RunFilter): [Dimension, Predicate][] {
  const known = dimensionsWith(Object.keys(f.by).filter((k) => k.startsWith(TAG)).map((k) => k.slice(TAG.length)));
  const out: [Dimension, Predicate][] = [];
  for (const d of known) { const p = predicateOf(f, d); if (isSet(p)) out.push([d, p]); }
  return out;
}
