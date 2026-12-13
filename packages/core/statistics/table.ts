import { columnOrder, pivot, type Pivot, type PivotNode } from '@isostride/core/analysis';
import type { RunFilter } from '@isostride/core/blocks';
import { axisDefs, keeps, parseFilter, type ShownAxis } from './axes';
import { DEFAULT_VALUES, parseValues, valueId, type Sources, type Value } from './measures';
import type { BuilderOptions } from './options';

/** A pivot's fields, read from its link (rows=week&cols=shoes&values=distance.sum&filter={…}), as saved pivots keep them. */
export interface PivotFieldsRead { rows: string[]; cols: string[]; values: Value[]; filter: RunFilter }

/** The levels a link holds (rows=year,month), each once. */
export const levelsOf = (text: string | null): string[] => [...new Set((text ?? '').split(',').filter(Boolean))];

/** The fields of a pivot's link: by week with no rows named, the usual values with none; an axis not known is left out. */
export function parsePivot(query: string | URLSearchParams, options: BuilderOptions | null): PivotFieldsRead {
  const q = typeof query === 'string' ? new URLSearchParams(query) : query;
  const known = new Set(axisDefs(options).map((d) => d.key));
  const rowsText = q.get('rows');
  // i18n-ignore: the axis's key, not a text
  const rows = rowsText === null ? ['week'] : levelsOf(rowsText).filter((k) => known.has(k));
  return { rows, cols: levelsOf(q.get('cols')).filter((k) => known.has(k) && !rows.includes(k)), values: parseValues(q.get('values')) ?? DEFAULT_VALUES, filter: parseFilter(q.get('filter')) };
}

export interface PivotTable { rowAxes: ShownAxis[]; colAxes: ShownAxis[]; values: Value[]; result: Pivot; empty: boolean }

/** The pivot of the fields given over the sources: its axes in words, and its cells. */
export function pivotTable(sources: Sources, fields: PivotFieldsRead, options: BuilderOptions | null, today: string): PivotTable {
  const { rows, cols, values, filter } = fields;
  const defs = axisDefs(options);
  const byMeasure = new Map(values.map((v) => [v.measure.key, v.measure.facts(sources).filter((f) => f.day <= today && keeps(filter, f))]));
  const facts = [...byMeasure.values()].flat();
  const build = (k: string) => defs.find((d) => d.key === k)!.build({ facts, today, options });
  const rowAxes = rows.map(build);
  const colAxes = cols.map(build);
  const result = pivot(values.map((v) => ({ facts: byMeasure.get(v.measure.key)!, aggregate: v.aggregate })), rowAxes, colAxes, today);
  return { rowAxes, colAxes, values, result, empty: !facts.length };
}

/** The pivot as a CSV file: a row a group and each of its members, a column a value of each group of columns. */
export function pivotCsv({ rowAxes, colAxes, values, result }: PivotTable): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const num = (x: number | null) => (x === null ? '' : String(Math.round(x * 100) / 100));
  const cols = columnOrder(result.cols);
  // i18n-ignore: the head of the CSV file, in English as its other columns
  const colName = (c: PivotNode) => (c.depth < 0 ? (colAxes.length ? 'Overall' : '') : c.path.map((m, l) => colAxes[l].label(m)).join(' / ') + (c.children.length ? ' total' : ''));
  const head = [...rowAxes.map((a) => a.key), ...cols.flatMap((c) => values.map((v) => `${colName(c)}${colName(c) ? ' ' : ''}${valueId(v)}`.trim()))];
  const lines: string[] = [];
  const walk = (n: PivotNode) => {
    for (const c of n.children) {
      const labels = rowAxes.map((a, l) => (l < c.path.length ? a.label(c.path[l]) : ''));
      lines.push([...labels, ...cols.flatMap((col) => values.map((_, vi) => num(result.cell(vi, c, col))))].map(esc).join(','));
      walk(c);
    }
  };
  walk(result.rows);
  // i18n-ignore
  const total = ['Overall', ...rowAxes.slice(1).map(() => ''), ...cols.flatMap((col) => values.map((_, vi) => num(result.cell(vi, result.rows, col))))];
  return [head.map(esc).join(','), ...lines, total.map(esc).join(',')].join('\n') + '\n';
}
