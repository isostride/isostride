import { z } from 'zod';
import { predicates, type Predicate, type RunFilter } from '@isostride/core/blocks';
import { matchesRunFilter } from '@isostride/core/detection';
import type { IndexedRun } from '@isostride/core/kernel';
import { ToolError, type Workspace } from './workspace';

/** A tool: what it is for, in words the agent chooses by; what it takes; what it does. */
export interface Tool<S extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  title: string;
  description: string;
  input: S;
  /** read: changes nothing the runner entered; change: adds to it or changes it; destructive: may take something away (all but the import can be undone) */
  kind: 'read' | 'change' | 'destructive';
  /** reaches beyond this computer: COROS */
  outside?: boolean;
  run: (ws: Workspace, args: z.infer<z.ZodObject<S>>) => Promise<unknown>;
}
/** A tool as it is listed with the others: its arguments checked by its own schema before it runs. */
export const tool = <S extends z.ZodRawShape>(t: Tool<S>): Tool => t as unknown as Tool;

export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a day as yyyy-mm-dd').refine((d) => { const x = new Date(`${d}T12:00:00Z`); return !Number.isNaN(x.getTime()) && x.toISOString().slice(0, 10) === d; }, 'no such day');
/** Two of a kind, low and high or the first and the second. Not z.tuple: it is written as a list under `items`, which Claude's API refuses (JSON Schema 2020-12), and the whole tool with it. */
export const two = <T extends z.ZodType>(of: T) => z.array(of).length(2) as unknown as z.ZodType<[z.infer<T>, z.infer<T>]>;
export const runId = z.string().describe('a run\'s id, from search_runs');

const predicate = z.union([
  z.object({ in: z.array(z.string()).min(1) }).strict(),
  z.object({ min: z.number().nullable(), max: z.number().nullable() }).strict(),
  z.object({ contains: z.string() }).strict(),
]);

/** Which runs: the dates and a condition on each dimension, the same filter as the segments' and the pivot's. */
export const runFilter = z.object({
  from: day.optional().describe('the first day'),
  to: day.optional().describe('the last day'),
  by: z.record(z.string(), predicate).optional().describe('a condition on each dimension of the run, by its key: {"workoutType":{"in":["race"]}}, {"temperature":{"min":20,"max":null}}, {"title":{"contains":"test"}}. The keys and their values: list_fields.'),
}).strict();

/** The filter as the app keeps it; a dimension it does not know is said, not left out in silence. */
export function filterOf(f: z.infer<typeof runFilter> | undefined): RunFilter {
  const out: RunFilter = { dateFrom: f?.from ?? null, dateTo: f?.to ?? null, by: (f?.by ?? {}) as Record<string, Predicate> };
  const known = new Set(predicates(out).map(([d]) => d.key));
  for (const [k, p] of Object.entries(out.by)) {
    const empty = 'min' in p && p.min === null && p.max === null;
    if (!known.has(k) && !empty) throw new ToolError(`No dimension "${k}": list_fields gives them.`);
  }
  return out;
}
export const runsOf = (runs: IndexedRun[], f: RunFilter): IndexedRun[] => runs.filter((r) => matchesRunFilter(f, r));
