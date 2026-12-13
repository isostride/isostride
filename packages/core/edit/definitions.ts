import { TAG, readDefinitions, renameInDefinitions, writeDefinitions, type BlockDefinition } from '@isostride/core/blocks';
import type { DataFolder } from '@isostride/core/fs';

/**
 * The runner's changes to the folder, the same from a screen of the app and from a tool of the MCP server (ADR "Logic
 * shared by the app and the MCP server"). Each reads the file as it is now and writes it back with the one change made, so
 * what was changed elsewhere since a screen opened stays. What is computed from it is not touched here: after a change of
 * the gear, the tags, the measurements or the model the caller refreshes the context (core/pipeline refreshContext, in the
 * app in the Processing Worker), after one of the segments the blocks (refreshBlocks).
 */

/** The segments' definitions changed as the file holds them now; gives back what it holds after. */
export async function changeDefinitions(folder: DataFolder, change: (all: BlockDefinition[]) => BlockDefinition[]): Promise<BlockDefinition[]> {
  const before = await readDefinitions(folder);
  const next = change(before);
  if (next.length !== before.length || next.some((d, i) => d !== before[i])) await writeDefinitions(folder, next);
  return next;
}

/** The field of a rule that names what is renamed: a kind of gear or of tag. */
export type RuleField = Parameters<typeof renameInDefinitions>[1];

/** The rules of the segments that name what is renamed follow it. */
export async function renameInRules(folder: DataFolder, field: RuleField, from: string, to: string): Promise<void> {
  await changeDefinitions(folder, (all) => renameInDefinitions(all, field, from, to));
}

/** Whether a segment's rule chooses its runs by a kind of tag. */
export const usesTagKind = (d: BlockDefinition, kind: string): boolean => d.params.type === 'rule' && d.params.runs.by[TAG + kind] !== undefined;

/** The rules that chose their runs by a kind of tag, without it (the kind is deleted). */
export async function dropTagKindFromRules(folder: DataFolder, kind: string): Promise<void> {
  await changeDefinitions(folder, (all) => all.map((d) => {
    if (d.params.type !== 'rule' || !usesTagKind(d, kind)) return d;
    const { [TAG + kind]: _gone, ...by } = d.params.runs.by;
    return { ...d, params: { ...d.params, runs: { ...d.params.runs, by } } };
  }));
}
