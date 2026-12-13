import { z } from 'zod';
import { columnOrder, type PivotNode } from '@isostride/core/analysis';
import { dimensionsWith } from '@isostride/core/blocks';
import { readSaved } from '@isostride/core/edit';
import { todayDay } from '@isostride/core/plan';
import { GROUP_NAMES, MEASURES, axisDefs, axisName, parsePivot, pivotCsv, pivotTable, statisticsSources, valueText } from '@isostride/core/statistics';
import { filterOf, runFilter, tool } from '../tool';
import { csv } from '../words';
import { ToolError, type Workspace } from '../workspace';

/** The link of a pivot, as the app keeps it, from its fields; a field not known is said. */
export async function pivotQuery(ws: Workspace, a: { rows?: string[]; columns?: string[]; values?: string[]; filter?: z.infer<typeof runFilter>; chart?: string }): Promise<string> {
  const known = axisDefs(await ws.options()).map((d) => d.key);
  const unknown = [...(a.rows ?? []), ...(a.columns ?? [])].filter((k) => !known.includes(k));
  if (unknown.length) throw new ToolError(`No field ${unknown.join(', ')}. The rows and columns take ${known.join(', ')}.`);
  for (const v of a.values ?? []) {
    const [key, agg] = v.split('.');
    const m = MEASURES.find((x) => x.key === key);
    if (!m) throw new ToolError(`No measure "${key}": ${MEASURES.map((x) => x.key).join(', ')}.`);
    if (!(m.aggregates as string[]).includes(agg)) throw new ToolError(`${key} is read by ${m.aggregates.map((x) => `${key}.${x}`).join(', ')}.`);
  }
  const filter = filterOf(a.filter);
  const q = new URLSearchParams({ rows: (a.rows ?? ['week']).join(',') });
  if (a.columns?.length) q.set('cols', a.columns.join(','));
  if (a.values?.length) q.set('values', a.values.join(','));
  if (filter.dateFrom || filter.dateTo || Object.keys(filter.by).length) q.set('filter', JSON.stringify(filter));
  if (a.chart) q.set('chart', a.chart);
  return q.toString();
}
export const pivotInput = {
  rows: z.array(z.string()).max(4).optional().describe('the levels of the rows: week (by default), month, year, monthOfYear, weekday, shoes, workoutType, tag:<kind id>… ; [] for one total'),
  columns: z.array(z.string()).max(3).optional().describe('the levels of the columns, the same fields'),
  values: z.array(z.string()).max(12).optional().describe('measure.aggregate: distance.sum, pace.mean, weight.change, form.last, cs.last… ; list_fields gives them'),
  filter: runFilter.optional(),
};

export const statisticsTools = [
  tool({
    name: 'list_fields', title: 'Fields to split, filter and measure by', kind: 'read',
    description: 'What get_statistics, the filters and the comparisons take: the fields of rows and columns, the dimensions of the runs with the values they hold, the measures with their aggregates, the metrics recorded.',
    input: {},
    run: async (ws) => {
      const [options, runs, metrics] = await Promise.all([ws.options(), ws.runs(), ws.metrics()]);
      return {
        rows_and_columns: axisDefs(options).map((d) => `${d.key}: ${axisName(d, options)}`),
        filter_dimensions: dimensionsWith((options.kinds ?? []).map((k) => k.id)).map((d) => {
          const held = [...new Set(runs.map((r) => d.of(r)).filter((v) => v !== null))];
          const nums = held.filter((v): v is number => typeof v === 'number');
          const about = d.kind === 'text' ? '{"contains":"…"}' : d.kind === 'range' ? (nums.length ? `{"min","max"} ${d.unit?.() ?? ''}, held ${Math.min(...nums)} to ${Math.max(...nums)}` : 'no run has a value') : `{"in":[…]} of ${held.slice(0, 40).map((v) => (d.member ? `${v}=${d.member(String(v))}` : v)).join(', ') || 'no value yet'}`;
          return `${d.key} (${options.kinds?.find((k) => `tag:${k.id}` === d.key)?.name ?? d.name}): ${about}`;
        }),
        measures: MEASURES.map((m) => `${m.key} (${GROUP_NAMES[m.group]}, ${m.name}): ${m.aggregates.join(', ')}`),
        metrics: metrics.map((m) => `${m.key}: ${m.name}${m.unit ? `, ${m.unit}` : ''}`),
      };
    },
  }),
  tool({
    name: 'get_statistics', title: 'Statistics', kind: 'read',
    description: 'A pivot of the training: any measure of the runs, the Log, the load model or the capacity, by periods, shoes, workout types, tags… with subtotals. The same as the app\'s Statistics. A CSV table with the units, or the plain numbers of the app\'s export.',
    input: { ...pivotInput, saved: z.string().optional().describe('instead: the id of a saved pivot'), raw: z.boolean().optional().describe('plain numbers, in the units they are kept in (m, s, s/km)') },
    run: async (ws, a) => {
      const today = todayDay();
      let query: string;
      if (a.saved) {
        const found = (await readSaved(ws.folder, 'pivots')).find((p) => p.id === a.saved);
        if (!found) throw new ToolError(`No saved pivot ${a.saved}: list_saved gives them.`);
        query = found.query;
      } else query = await pivotQuery(ws, a);
      const [runs, settings, options] = [await ws.runs(), await ws.settings(), await ws.options()];
      const fields = parsePivot(query, options);
      const summaries = fields.values.some((v) => v.measure.efforts) ? await ws.summaries() : null;
      const sources = statisticsSources(runs, settings, summaries, today);
      const table = pivotTable(sources, fields, options, today);
      if (table.empty) return 'No data under this filter.';
      if (a.raw) return pivotCsv(table);
      const { rowAxes, colAxes, values, result } = table;
      const cols = columnOrder(result.cols);
      const nameOf = (axes: typeof rowAxes, n: PivotNode) => (n.depth < 0 ? 'All' : n.path.map((m, l) => axes[l].label(m)).join(' › '));
      const rows: Record<string, unknown>[] = [];
      const add = (n: PivotNode) => {
        const row: Record<string, unknown> = { [rowAxes.map((x) => x.name).join(' › ') || 'Total']: nameOf(rowAxes, n) };
        for (const c of cols) values.forEach((v, i) => { const x = result.cell(i, n, c); row[`${colAxes.length ? `${nameOf(colAxes, c)}: ` : ''}${v.measure.name} (${v.aggregate})`] = x === null ? '' : valueText(v, x, sources); });
        rows.push(row);
      };
      const walk = (n: PivotNode) => { for (const c of n.children) { add(c); walk(c); } };
      walk(result.rows);
      if (rowAxes.length) add(result.rows); else if (!rows.length) add(result.rows);
      if (rows.length > 1500) throw new ToolError(`${rows.length} rows: narrow the filter or take longer periods.`);
      return csv(rows);
    },
  }),
];
