/**
 * The runner's training by period, as a pivot (requirement "Analysis by period"): each week, month or
 * year from the first fact to today a row, and each value the runner chooses a column: a measure (the
 * runs' distance, the Log's weight, the load model's form…) by an aggregate (sum, mean, max, change…).
 * A measure is a list of facts, a value on a day each; an aggregate folds a period's facts into one.
 */

export type PeriodBy = 'week' | 'month' | 'year';
export const PERIODS: PeriodBy[] = ['week', 'month', 'year'];

export type Aggregate = 'count' | 'sum' | 'mean' | 'median' | 'min' | 'max' | 'first' | 'last' | 'change';
export const AGGREGATES: Aggregate[] = ['count', 'sum', 'mean', 'median', 'min', 'max', 'first', 'last', 'change'];
/** Aggregates whose value with no facts is zero, not unknown: a week with no run ran 0 km. */
export const ADDITIVE: readonly Aggregate[] = ['count', 'sum'];

/** A measure's value on a day: a run's distance, a weighing, the form at the end of a day. */
export interface Fact<R = unknown> {
  /** YYYY-MM-DD */
  day: string;
  value: number;
  /** its weight in a mean (a run's time for its heart rate, its distance for its pace); 1 when left out */
  weight?: number;
  /** the run it is of; none for a fact of a day (a weighing, the load model's state) */
  run?: R;
}

export interface Period {
  /** its first day, YYYY-MM-DD: a Monday, the 1st of a month or of January */
  start: string;
  /** its last day, YYYY-MM-DD */
  end: string;
  /** today lies in it: what it holds is so far */
  partial: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dayText = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** A day at noon: no change of the clock moves it to another day. */
const noon = (day: string) => new Date(`${day}T12:00:00`);

/** The first day of the period a day lies in. */
export function periodStart(day: string, by: PeriodBy): string {
  if (by === 'year') return `${day.slice(0, 4)}-01-01`;
  if (by === 'month') return `${day.slice(0, 7)}-01`;
  const d = noon(day);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayText(d);
}

/** The first day of the period after the one starting on `start`. */
export function nextStart(start: string, by: PeriodBy): string {
  const d = noon(start);
  if (by === 'year') d.setFullYear(d.getFullYear() + 1);
  else if (by === 'month') d.setMonth(d.getMonth() + 1);
  else d.setDate(d.getDate() + 7);
  return dayText(d);
}

const dayBefore = (day: string) => {
  const d = noon(day);
  d.setDate(d.getDate() - 1);
  return dayText(d);
};

/** Every period from the one holding `first` to the one holding `today`, oldest first; none when `first` is after today. */
export function periodsOf(first: string | null, today: string, by: PeriodBy): Period[] {
  if (!first || first > today) return [];
  const out: Period[] = [];
  const last = periodStart(today, by);
  for (let start = periodStart(first, by); start <= last; start = nextStart(start, by)) {
    const end = dayBefore(nextStart(start, by));
    out.push({ start, end, partial: today <= end });
  }
  return out;
}

/** The first day of any of the facts up to today; null with none. */
export function firstDay(facts: Fact[][], today: string): string | null {
  let first: string | null = null;
  for (const list of facts) for (const f of list) if (f.day <= today && (first === null || f.day < first)) first = f.day;
  return first;
}

export const mean = (fs: Fact[]): number | null => {
  let sum = 0, weights = 0;
  for (const f of fs) { const w = f.weight ?? 1; sum += f.value * w; weights += w; }
  return weights > 0 ? sum / weights : null;
};

export function fold(fs: Fact[], agg: Exclude<Aggregate, 'change'>): number | null {
  if (agg === 'count') return fs.length;
  if (agg === 'sum') return fs.reduce((a, f) => a + f.value, 0);
  if (!fs.length) return null;
  if (agg === 'mean') return mean(fs);
  if (agg === 'first') return fs[0].value;
  if (agg === 'last') return fs[fs.length - 1].value;
  const vs = fs.map((f) => f.value).sort((a, b) => a - b);
  if (agg === 'min') return vs[0];
  if (agg === 'max') return vs[vs.length - 1];
  const mid = vs.length >> 1;
  return vs.length % 2 ? vs[mid] : (vs[mid - 1] + vs[mid]) / 2;
}

/**
 * A measure's facts by an aggregate, a value for each period: zero for a count or a sum with no facts,
 * null for any other. The change is the period's mean less that of the last period before it with a fact.
 */
export function aggregateFacts(facts: Fact[], periods: Period[], agg: Aggregate): (number | null)[] {
  const by = new Map<string, Fact[]>();
  const sorted = [...facts].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  let i = 0;
  for (const p of periods) {
    const mine: Fact[] = [];
    while (i < sorted.length && sorted[i].day < p.start) i++;
    while (i < sorted.length && sorted[i].day <= p.end) mine.push(sorted[i++]);
    by.set(p.start, mine);
  }
  let before: number | null = null;
  return periods.map((p) => {
    const mine = by.get(p.start)!;
    if (agg !== 'change') return fold(mine, agg);
    const now = mean(mine);
    const change = now !== null && before !== null ? now - before : null;
    if (now !== null) before = now;
    return change;
  });
}

/** A column of the pivot as CSV keeps it: its key and its value in each period. */
export interface CsvColumn {
  key: string;
  values: (number | null)[];
  /** decimals kept; 2 when left out */
  digits?: number;
}

/** The periods as CSV, oldest first: one row a period, a column a value. */
export function periodsCsv(periods: Period[], columns: CsvColumn[]): string {
  const cell = (v: number | null, digits: number) => (v === null ? '' : String(Math.round(v * 10 ** digits) / 10 ** digits));
  const head = ['start', 'end', 'partial', ...columns.map((c) => c.key)];
  const lines = periods.map((p, i) => [p.start, p.end, p.partial ? '1' : '0', ...columns.map((c) => cell(c.values[i], c.digits ?? 2))].join(','));
  return [head.join(','), ...lines].join('\n') + '\n';
}
