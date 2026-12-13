import { periodStart, periodsOf, firstDay, type Axis, type Fact, type PeriodBy } from '@isostride/core/analysis';
import { MONTH_WORDS, WEEKDAY_WORDS, dimensionsWith, meets, predicates, type Dimension, type RunFilter } from '@isostride/core/blocks';
import { dateText, msg, t } from '@isostride/core/i18n';
import type { IndexedRun } from '@isostride/core/kernel';
import type { BuilderOptions } from './options';

/**
 * The axes of the pivot (requirement "Analysis as a pivot"): the time, read from a fact's day (so a
 * weighing or the load model's state splits by it too), and the dimensions of the runs (the registry of
 * core/blocks/dimensions: the workout type, the shoes, the runner's own tags…), read from a fact's run (a
 * fact of a day has no member of them).
 */

export type RunFact = Fact<IndexedRun>;

/** An axis as the screen shows it: the pivot's axis, and each member in words. */
export interface ShownAxis extends Axis<IndexedRun> {
  name: string;
  label: (member: string) => string;
}

/** What the axes are built from: the facts of every value, today, and what the runs offer (the runner's names of the kinds of tag). */
export interface AxisContext {
  facts: RunFact[];
  today: string;
  options: BuilderOptions | null;
}

export interface AxisDef {
  key: string;
  /** a key of the texts, or the runner's own name of a kind of tag */
  name: string;
  group: 'time' | 'runs';
  build: (c: AxisContext) => ShownAxis;
}

/** The member of a run with no value of a dimension: shown as such, after the others. */
const NONE = '∅';
const noon = (day: string) => new Date(`${day}T12:00:00`);
const dayAfter = (day: string) => { const d = noon(day); d.setDate(d.getDate() + 1); return d; };

const PERIOD_AXES: [PeriodBy, string][] = [['week', msg('Week')], ['month', msg('Month')], ['year', msg('Year')]];

function periodAxis(by: PeriodBy, name: string): AxisDef {
  return {
    key: by, name, group: 'time',
    build: ({ facts, today }) => ({
      key: by, name: t(name), ofDay: true, time: true,
      members: periodsOf(firstDay([facts], today), today, by).map((p) => p.start),
      memberOf: (f) => periodStart(f.day, by),
      label: (start) => {
        if (by === 'year') return start.slice(0, 4);
        if (by === 'month') return dateText(noon(start), { month: 'long', year: 'numeric' });
        const end = dayAfter(start); end.setDate(end.getDate() + 5);
        return `${dateText(noon(start), { day: 'numeric', month: 'short' })} – ${dateText(end, { day: 'numeric', month: 'short', year: 'numeric' })}`;
      },
    }),
  };
}

/** A cycle of the calendar: the months of the year, the days of the week. */
function cycleAxis(key: string, name: string, words: string[], of: (d: Date) => number): AxisDef {
  const members = words.map((_, i) => String(i + 1));
  return { key, name, group: 'time', build: () => ({ key, name: t(name), ofDay: true, time: false, members, memberOf: (f) => String(of(noon(f.day))), label: (m) => t(words[+m - 1] ?? m) }) };
}

/** A dimension of the runs as an axis: its members those the facts' runs hold, in the order of their names, the runs with none last. */
function runAxis(d: Dimension, name: (o: BuilderOptions | null) => string): AxisDef {
  return {
    key: d.key, name: d.name, group: 'runs',
    build: ({ facts, options }) => {
      const memberOf = (f: RunFact) => (f.run ? String(d.of(f.run) ?? NONE) : null);
      const seen = [...new Set(facts.flatMap((f) => { const m = memberOf(f); return m === null ? [] : [m]; }))];
      const label = (m: string) => (m === NONE ? t('Not set') : d.member ? t(d.member(m)) : m);
      const members = seen.sort((a, b) => (a === NONE ? 1 : b === NONE ? -1 : d.members ? d.members.indexOf(a) - d.members.indexOf(b) : label(a).localeCompare(label(b))));
      return { key: d.key, name: name(options), ofDay: false, time: false, members, memberOf, label };
    },
  };
}

/** Time dimensions the runs' registry holds as well: the axes of time read them from the day. */
const OWN_TIME = ['weekday', 'month', 'year'];

/** Every axis, the time first, then the runs' dimensions (the runner's kinds of tag in their place). */
export function axisDefs(options: BuilderOptions | null): AxisDef[] {
  const kinds = options?.kinds ?? [];
  const runs = dimensionsWith(kinds.map((k) => k.id))
    .filter((d) => d.kind === 'members' && !d.filterOnly && !OWN_TIME.includes(d.key))
    .map((d) => runAxis(d, (o) => o?.kinds?.find((k) => `tag:${k.id}` === d.key)?.name ?? o?.kindNames?.[d.key] ?? t(d.name)));
  return [
    ...PERIOD_AXES.map(([by, name]) => periodAxis(by, name)),
    cycleAxis('monthOfYear', msg('Month of the year'), MONTH_WORDS, (d) => d.getMonth() + 1),
    cycleAxis('weekday', msg('Weekday'), WEEKDAY_WORDS, (d) => ((d.getDay() + 6) % 7) + 1),
    ...runs,
  ];
}

/** The axis's name in words: the runner's own name of a kind of tag as it is, any other through t(). */
export const axisName = (a: AxisDef, options: BuilderOptions | null): string =>
  a.key.startsWith('tag:') ? options?.kinds?.find((k) => `tag:${k.id}` === a.key)?.name ?? a.key : options?.kindNames?.[a.key] ?? t(a.name);

/** The filter with nothing set. */
export const NO_FILTER: RunFilter = { dateFrom: null, dateTo: null, by: {} };

/** The filter a link holds (filter={…}); none when it does not read. */
export function parseFilter(text: string | null): RunFilter {
  if (!text) return NO_FILTER;
  try {
    const f = JSON.parse(text) as Partial<RunFilter>;
    return { dateFrom: typeof f.dateFrom === 'string' ? f.dateFrom : null, dateTo: typeof f.dateTo === 'string' ? f.dateTo : null, by: f.by && typeof f.by === 'object' ? f.by : {} };
  } catch { return NO_FILTER; }
}

export const isFiltered = (f: RunFilter) => f.dateFrom !== null || f.dateTo !== null || Object.keys(f.by).length > 0;

/**
 * True when a fact passes the filter: its day within the dates; a run's fact its run meeting every
 * dimension checked. A fact of a day is kept by the dates alone: the runs' dimensions say nothing of it.
 */
export function keeps(f: RunFilter, fact: RunFact): boolean {
  if ((f.dateFrom !== null && fact.day < f.dateFrom) || (f.dateTo !== null && fact.day > f.dateTo)) return false;
  return !fact.run || predicates(f).every(([d, p]) => meets(d.of(fact.run!), p));
}
