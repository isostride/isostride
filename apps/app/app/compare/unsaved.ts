import type { BlockDefinition } from '@isostride/core/blocks';
import type { SavedAnalysis } from '@isostride/core/compare';

/**
 * Segments shown in Compare before they are saved (Compare these efforts opens Compare
 * with those efforts as a trend, as the runner agreed): a same route or a same profile from Find
 * similar is too large for the link, so it waits in this tab of the browser under a short code the
 * link carries (t~…), until it is saved or the tab is closed.
 */
const KEY = 'strideprism.unsavedSegments';

/** True for the code of an unsaved segment. */
export const isUnsaved = (code: string) => code.startsWith('t~');

function all(): Record<string, BlockDefinition> {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Record<string, BlockDefinition>; } catch { return {}; }
}

/** The segments the saved comparisons keep with them, by code: read from the data folder, in any tab. */
const saved = new Map<string, BlockDefinition>();
export function rememberSaved(list: SavedAnalysis[]): void {
  for (const a of list) for (const [code, def] of Object.entries(a.segments ?? {})) saved.set(code, def);
}

/** The segment kept under a code, or null (another tab, or the tab was closed, and no saved comparison keeps it). */
export function readUnsaved(code: string): BlockDefinition | null {
  return isUnsaved(code) ? all()[code] ?? saved.get(code) ?? null : null;
}

/** Keeps a segment for this tab: its code, for the link (a new code unless one is given). */
export function keepUnsaved(def: BlockDefinition, code = `t~${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`): string {
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...all(), [code]: def })); } catch { /* not kept: the link opens nothing */ }
  return code;
}
