import { z } from 'zod';
import { blockMetricsOf, readDefinitions, type BlockDefinition } from '@isostride/core/blocks';
import { AGGREGATES, ANALYSIS_VIEWS, MAX_ITEMS, contextFieldsOf, formatItems, parseItems, segmentName, suggestAnalyses, suggestionId, upsertAnalysis, withViews, type AnalysisItem, type SavedAnalysis } from '@isostride/core/compare';
import { DEFAULT_TILES, TILE_KINDS, addTile, readDashboard, sizeOf, writeDashboard, type Tile, type TileKind } from '@isostride/core/dashboard';
import { changeSaved, readSaved } from '@isostride/core/edit';
import { FITNESS_TABS } from '@isostride/core/load';
import { PIVOT_SUGGESTIONS, pivotSuggestionId } from '@isostride/core/statistics';
import { tool } from '../tool';
import { kept } from '../words';
import { ToolError, type Workspace } from '../workspace';
import { pivotInput, pivotQuery } from './statistics';

const activeSegments = async (ws: Workspace): Promise<BlockDefinition[]> => (await readDefinitions(ws.folder)).filter((d) => d.status === 'active');
/** The comparisons offered for the segments kept, those saved already left out. */
const comparisonsOffered = async (ws: Workspace, saved: SavedAnalysis[]) => suggestAnalyses(await ws.keptInstances(), (await activeSegments(ws)).map((d) => d.id), saved.map((a) => a.id));

/** The views of the Fitness screen a tile shows, as "load/form". */
const VIEWS = FITNESS_TABS.filter((t) => t.key !== 'whatif').flatMap((t) => t.views.map((v) => ({ ref: `${t.key}/${v.key}`, name: `${t.name}: ${v.name}`, models: v.models })));
const MODELS = [...new Set(VIEWS.flatMap((v) => v.models as string[]))];

export const savedTools = [
  tool({
    name: 'list_saved', title: 'Saved comparisons and pivots', kind: 'read',
    description: 'The comparisons and the pivots saved by name in the app, and those it suggests. get_statistics runs a saved pivot by its id; compare_segments takes the segments of a comparison.',
    input: {},
    run: async (ws) => {
      const [comparisons, pivots, defs] = [await readSaved(ws.folder, 'analyses'), await readSaved(ws.folder, 'pivots'), await activeSegments(ws)];
      const fields = (query: string) => { const q = new URLSearchParams(query); return kept({ rows: q.get('rows')?.split(','), columns: q.get('cols')?.split(','), values: q.get('values')?.split(','), filter: q.get('filter') ? JSON.parse(q.get('filter')!) as unknown : null, chart: q.get('chart') }); };
      return {
        comparisons: comparisons.map((a) => { const q = new URLSearchParams(a.query); return kept({ id: a.id, name: a.name, description: a.description, saved: a.savedAt.slice(0, 10), of: parseItems(q.get('items')).map((i) => ({ [i.kind === 'run' ? 'run' : 'segment']: i.id, name: defs.filter((d) => d.id === i.id).map(segmentName)[0] })), metrics: q.get('m')?.split(','), series_by: q.get('series'), view: q.get('v') ?? 'time' }); }),
        pivots: pivots.map((a) => kept({ id: a.id, name: a.name, description: a.description, saved: a.savedAt.slice(0, 10), ...fields(a.query) })),
        suggested_comparisons: (await comparisonsOffered(ws, comparisons)).map((s) => ({ suggestion: s.key, name: s.name, about: s.about, segment: s.segmentId })),
        suggested_pivots: PIVOT_SUGGESTIONS.filter((s) => !pivots.some((p) => p.id === pivotSuggestionId(s.key))).map((s) => ({ suggestion: s.key, name: s.name, about: s.about, ...fields(s.query) })),
      };
    },
  }),
  tool({
    name: 'save_comparison', title: 'Save a comparison', kind: 'change',
    description: `Keeps a comparison of up to ${MAX_ITEMS} segments and runs under a name, for the app's Comparisons and its Dashboard; or keeps one of the suggested. With an id, the one kept is written over.`,
    input: {
      id: z.string().optional(), suggestion: z.string().optional().describe('from list_saved, instead of the rest'), name: z.string().trim().min(1).max(120).optional(), description: z.string().max(2000).optional(),
      segments: z.array(z.string()).max(MAX_ITEMS).optional(), runs: z.array(z.string()).max(MAX_ITEMS).optional(), metrics: z.array(z.string()).max(8).optional().describe('speed by default; one chart each over time'),
      view: z.enum(ANALYSIS_VIEWS).optional().describe('time: over the dates; dist: a distribution of the first metric (a heatmap with the second); rel: the second metric against the first'),
      series_by: z.string().optional().describe('a dimension whose values make the series of the first segment: shoes, device, workoutType…'),
      resolution: z.enum(AGGREGATES).optional().describe('what a point is: each effort, run, week or month'), evened: z.boolean().optional().describe('the pace\'s share taken out: true by default, as in the app'),
    },
    run: (ws, a) => ws.change('save_comparison', async (folder) => {
      const now = await readSaved(folder, 'analyses');
      let made: { id?: string; name: string; query: string; description?: string };
      if (a.suggestion) {
        const s = (await comparisonsOffered(ws, now)).find((x) => x.key === a.suggestion);
        if (!s) throw new ToolError(`No suggestion ${a.suggestion}: list_saved gives them.`);
        made = { id: suggestionId(s.key), name: a.name ?? s.name, query: s.query, description: a.description ?? s.about };
      } else {
        const before = a.id ? now.find((x) => x.id === a.id) : undefined;
        if (a.id && !before) throw new ToolError(`No saved comparison ${a.id}: list_saved gives them.`);
        const q = new URLSearchParams(before?.query ?? '');
        if (a.segments || a.runs) {
          const defs = await activeSegments(ws);
          for (const id of a.segments ?? []) if (!defs.some((d) => d.id === id)) throw new ToolError(`No segment ${id}: list_segments gives them.`);
          for (const id of a.runs ?? []) await ws.run(id);
          const items: AnalysisItem[] = [...(a.segments ?? []).map((id) => ({ kind: 'block' as const, id })), ...(a.runs ?? []).map((id) => ({ kind: 'run' as const, id }))].map((i, slot) => ({ ...i, slot }));
          if (items.length > MAX_ITEMS) throw new ToolError(`A comparison holds at most ${MAX_ITEMS} segments and runs.`);
          q.set('items', formatItems(items));
        }
        if (!q.get('items')) throw new ToolError('A comparison takes segments or runs.');
        const held = blockMetricsOf((await ws.metrics()).map((m) => m.key));
        const unknown = (a.metrics ?? []).filter((m) => !held.includes(m));
        if (unknown.length) throw new ToolError(`No metric ${unknown.join(', ')}: ${held.join(', ')}.`);
        if (a.metrics?.length) { for (const k of ['dx', 'dy', 'rx', 'ry']) q.delete(k); q.set('m', a.metrics.join(',')); }
        if (a.view) {
          const [x, y] = a.metrics ?? (q.get('m') ?? 'speed').split(',');
          if (a.view === 'time') q.delete('v'); else q.set('v', a.view);
          if (a.view === 'dist') { q.set('dx', x); if (y) q.set('dy', y); else q.delete('dy'); }
          if (a.view === 'rel') { if (!y) throw new ToolError('The relation takes two metrics.'); q.set('rx', x); q.set('ry', y); }
        }
        if (a.series_by) {
          const of = parseItems(q.get('items')).find((i) => i.kind === 'block');
          const fields = contextFieldsOf((await ws.keptInstances()).filter((i) => i.definitionId === of?.id), new Map((await ws.runs()).map((r) => [r.id, r])));
          if (!of || !fields.includes(a.series_by)) throw new ToolError(`No dimension ${a.series_by} on the efforts of the first segment: ${fields.join(', ') || 'none'}.`);
          q.set('series', a.series_by);
          q.set('si', of.id);
        }
        if (a.resolution) q.set('agg', a.resolution);
        if (a.evened === false) q.set('pace', 'raw'); else if (a.evened) q.delete('pace');
        const name = a.name ?? before?.name;
        if (!name) throw new ToolError('A saved comparison takes a name.');
        made = { id: before?.id, name, query: a.view ? withViews(q.toString(), [...ANALYSIS_VIEWS]) : q.toString(), description: a.description };
      }
      let saved: SavedAnalysis | undefined;
      await changeSaved(folder, 'analyses', (all) => { const r = upsertAnalysis(all, made); saved = r.saved; return r.list; });
      return { summary: `Comparison saved: ${saved!.name}`, refresh: null, result: { id: saved!.id, name: saved!.name } };
    }),
  }),
  tool({
    name: 'save_pivot', title: 'Save a pivot', kind: 'change',
    description: 'Keeps a pivot of Statistics under a name, for the app and its Dashboard: the same rows, columns, values and filter as get_statistics takes; or keeps one of the suggested. With an id, the one kept is written over.',
    input: { id: z.string().optional(), suggestion: z.string().optional(), name: z.string().trim().min(1).max(120).optional(), description: z.string().max(2000).optional(), ...pivotInput, chart: z.string().optional().describe('one of the values, drawn over the table') },
    run: (ws, a) => ws.change('save_pivot', async (folder) => {
      const now = await readSaved(folder, 'pivots');
      const s = a.suggestion ? PIVOT_SUGGESTIONS.find((x) => x.key === a.suggestion) : undefined;
      if (a.suggestion && !s) throw new ToolError(`No suggestion ${a.suggestion}: ${PIVOT_SUGGESTIONS.map((x) => x.key).join(', ')}.`);
      const before = a.id ? now.find((x) => x.id === a.id) : undefined;
      if (a.id && !before) throw new ToolError(`No saved pivot ${a.id}: list_saved gives them.`);
      const name = a.name ?? before?.name ?? s?.name;
      if (!name) throw new ToolError('A saved pivot takes a name.');
      if (a.chart && a.values && !a.values.includes(a.chart)) throw new ToolError(`The chart draws one of the values: ${a.values.join(', ')}.`);
      const given = a.rows || a.columns || a.values || a.filter || a.chart;
      const query = s && !given ? s.query : before && !given ? before.query : await pivotQuery(ws, a);
      let saved: SavedAnalysis | undefined;
      await changeSaved(folder, 'pivots', (all) => { const r = upsertAnalysis(all, { id: before?.id ?? (s ? pivotSuggestionId(s.key) : undefined), name, query, description: a.description ?? s?.about }); saved = r.saved; return r.list; });
      return { summary: `Pivot saved: ${saved!.name}`, refresh: null, result: { id: saved!.id, name: saved!.name } };
    }),
  }),
  tool({
    name: 'delete_saved', title: 'Delete a saved comparison or pivot', kind: 'destructive',
    description: 'Deletes a saved comparison or a saved pivot by its id. The runs and the segments stay.',
    input: { id: z.string() },
    run: (ws, a) => ws.change('delete_saved', async (folder) => {
      for (const kind of ['analyses', 'pivots'] as const) {
        const found = (await readSaved(folder, kind)).find((x) => x.id === a.id);
        if (!found) continue;
        await changeSaved(folder, kind, (all) => all.filter((x) => x.id !== a.id));
        return { summary: `${kind === 'pivots' ? 'Pivot' : 'Comparison'} deleted: ${found.name}`, refresh: null };
      }
      throw new ToolError(`Nothing saved as ${a.id}: list_saved gives them.`);
    }),
  }),
  tool({
    name: 'get_dashboard', title: 'The Dashboard', kind: 'read',
    description: 'The tiles of the app\'s Dashboard in their order, and what else can be put there.',
    input: {},
    run: async (ws) => ({
      tiles: (await readDashboard(ws.folder)).map((t) => kept({ kind: t.kind, ref: t.ref, name: t.name, opts: t.opts, size: sizeOf(t) })),
      kinds: TILE_KINDS.map((k) => `${k.kind}: ${k.title}${k.of ? `, its ref ${k.of === 'run' ? 'a run\'s id' : k.of === 'segment' ? 'a segment\'s id' : k.of === 'analysis' ? 'a saved comparison\'s id' : k.of === 'pivot' ? 'a saved pivot\'s id' : k.of === 'model' ? 'a model' : 'a view of Fitness'}` : ''}`),
      models: MODELS, fitness_views: VIEWS.map((v) => `${v.ref}: ${v.name}`),
      sizes: '1, 2 or 3 thirds of the row',
    }),
  }),
  tool({
    name: 'set_dashboard', title: 'Arrange the Dashboard', kind: 'destructive',
    description: 'Writes the Dashboard\'s tiles, the whole list in its order: read get_dashboard first and give every tile that should stay. reset: true goes back to the tiles the app starts with.',
    input: {
      tiles: z.array(z.object({ kind: z.string(), ref: z.string().optional(), name: z.string().optional(), opts: z.string().optional().describe('today: "tomorrow" shows tomorrow; a run: its metrics, "speed,heartRate"'), size: z.number().int().min(1).max(3).optional() }).strict()).max(60).optional(),
      reset: z.boolean().optional(),
    },
    run: (ws, a) => ws.change('set_dashboard', async (folder) => {
      if (!a.tiles === !a.reset) throw new ToolError('Give tiles or reset.');
      const before = await readDashboard(folder);
      let tiles: Tile[] = [];
      if (a.reset) tiles = DEFAULT_TILES;
      else {
        const [runs, defs, comparisons, pivots] = [await ws.runs(), await activeSegments(ws), await readSaved(folder, 'analyses'), await readSaved(folder, 'pivots')];
        const there: Partial<Record<TileKind, (ref: string) => boolean>> = {
          run: (r) => runs.some((x) => x.id === r), segment: (r) => defs.some((x) => x.id === r), analysis: (r) => comparisons.some((x) => x.id === r), 'saved-pivot': (r) => pivots.some((x) => x.id === r),
          model: (r) => MODELS.includes(r), perf: (r) => VIEWS.some((v) => v.ref === r),
        };
        for (const t of a.tiles!) {
          const kind = t.kind as TileKind;
          // A tile the runner pinned in the app stays as it is, whatever it names.
          const was = before.find((x) => x.kind === kind && x.ref === t.ref);
          const of = TILE_KINDS.find((k) => k.kind === kind);
          if (!was && !of) throw new ToolError(`No kind of tile "${t.kind}": ${TILE_KINDS.map((k) => k.kind).join(', ')}.`);
          if (!was && of?.of && !(t.ref && there[kind]!(t.ref))) throw new ToolError(`A tile ${kind} takes a ref: ${t.ref ? `there is no ${t.ref}` : 'get_dashboard says what'}.`);
          if (!was && !of?.of && t.ref) throw new ToolError(`A tile ${kind} takes no ref.`);
          const next = addTile(tiles, kind, t.ref, { name: t.name ?? was?.name, opts: t.opts ?? was?.opts });
          if (next === tiles) throw new ToolError(`The tile ${kind}${t.ref ? ` ${t.ref}` : ''} is given twice.`);
          const size = t.size ?? was?.size;
          tiles = size ? next.map((x, i) => (i === next.length - 1 ? { ...x, size: size as Tile['size'] } : x)) : next;
        }
      }
      await writeDashboard(folder, tiles);
      return { summary: a.reset ? 'Dashboard set back to its first tiles' : `Dashboard arranged: ${tiles.length} tiles`, refresh: null };
    }),
  }),
];
