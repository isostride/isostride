/**
 * Saved analyses (the runner's request of 22 Nov 2026: "powinno byc puste .. ale chce miec
 * mozliwosc zapisania analiz"; requirement "Saved analyses"): Analysis opens empty, and what it
 * shows (its segments and runs, metrics, tab and curve, as its link carries them) can be kept under a
 * name and opened again. Kept in the data folder, user/analyses.json, beside the segments.
 */
import { t } from '@/lib/i18n';

export interface SavedAnalysis {
  id: string;
  name: string;
  /** the link of Analysis, without the saved analysis' own id: items=…&m=…&tab=… */
  query: string;
  /** ISO time of the last save */
  savedAt: string;
  /** what it is for, in the runner's words (the runner's "dodaj opisy do analiz .... szczegolnie jest to istotne w zapisanych analizach") */
  description?: string;
}

export interface SavedAnalysesFile {
  analyses: SavedAnalysis[];
}

/** The link parameter naming the saved analysis that is open. */
export const SAVED_PARAM = 'a';

/** What of a link a saved analysis keeps: everything but the id of the analysis open and a one-off block link (def=). */
export function analysisQuery(query: string): string {
  const q = new URLSearchParams(query);
  q.delete(SAVED_PARAM);
  q.delete('def');
  return q.toString();
}

/** The name a new analysis is offered: its items' names joined, or "Analysis" with none. */
export function defaultAnalysisName(labels: string[]): string {
  const named = labels.filter((l) => l.trim());
  if (!named.length) return t('Analysis');
  const text = named.join(' + ');
  return text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text;
}

/**
 * Keeps an analysis: the one with `id` changed in place (its name and link), or a new one at the
 * top. A name already used by another analysis gets " (2)", " (3)"… so the list tells them apart.
 */
export function upsertAnalysis(list: SavedAnalysis[], a: { id?: string; name: string; query: string; description?: string }, now = new Date()): { list: SavedAnalysis[]; saved: SavedAnalysis } {
  const base = a.name.trim() || t('Analysis');
  const taken = new Set(list.filter((x) => x.id !== a.id).map((x) => x.name));
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} (${n})`;
  // Its description as given; none given, the one it had (saved again in place).
  const description = (a.description ?? list.find((x) => x.id === a.id)?.description ?? '').trim();
  const saved: SavedAnalysis = { id: a.id ?? `an-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name, query: analysisQuery(a.query), savedAt: now.toISOString(), ...(description ? { description } : {}) };
  const at = a.id ? list.findIndex((x) => x.id === a.id) : -1;
  return { list: at >= 0 ? list.map((x, i) => (i === at ? saved : x)) : [saved, ...list], saved };
}

export function removeAnalysis(list: SavedAnalysis[], id: string): SavedAnalysis[] {
  return list.filter((x) => x.id !== id);
}

/** True when the link shown differs from what the analysis keeps: there is something to save. */
export function analysisChanged(saved: SavedAnalysis | null, query: string): boolean {
  return !saved || saved.query !== analysisQuery(query);
}

/**
 * The views an analysis makes sense in (the runner's "w saved comparison daj mozliwosc wyszarzania widokow ktore nie maja sensu
 * dla danej analizy"): views=time,dist,rel in its link, the others greyed out; every view when left out.
 */
export type AnalysisView = 'time' | 'dist' | 'rel';
export const ANALYSIS_VIEWS: AnalysisView[] = ['time', 'dist', 'rel'];
export function viewsOf(query: string | URLSearchParams): AnalysisView[] {
  const q = typeof query === 'string' ? new URLSearchParams(query) : query;
  const given = (q.get('views') ?? '').split(',').filter((v): v is AnalysisView => (ANALYSIS_VIEWS as string[]).includes(v));
  return given.length ? ANALYSIS_VIEWS.filter((v) => given.includes(v)) : [...ANALYSIS_VIEWS];
}
/** A link with its views: all of them left out of it; none kept as all; the view shown one of them. */
export function withViews(query: string, views: AnalysisView[]): string {
  const q = new URLSearchParams(query);
  const kept = ANALYSIS_VIEWS.filter((v) => views.includes(v));
  if (!kept.length || kept.length === ANALYSIS_VIEWS.length) q.delete('views'); else q.set('views', kept.join(','));
  const shown = (q.get('v') as AnalysisView | null) ?? 'time';
  if (kept.length && !kept.includes(shown)) { if (kept[0] === 'time') q.delete('v'); else q.set('v', kept[0]); }
  return q.toString();
}
