import type { DataFolder } from '@isostride/core/fs';
import { BUILT_IN_KINDS, readRunTags, removeKind, renameKindValue, writeRunTags, type RunTagsFile } from '@isostride/core/gear';
import { dropTagKindFromRules, renameInRules, type RuleField } from './definitions';

/** The tags changed as the file holds them now: a note or a tag set meanwhile on a run stays. */
export async function changeTags(folder: DataFolder, change: (file: RunTagsFile) => RunTagsFile): Promise<RunTagsFile> {
  const next = change(await readRunTags(folder));
  await writeRunTags(folder, next);
  return next;
}

/** A kind's field in the segments' rules: a built-in one's list, one of the runner's under tags. */
// i18n-ignore: a key of a kind of tag, not a text
const ruleField = (kind: string): RuleField => BUILT_IN_KINDS.find((k) => k.id === kind)?.list ?? (`tags.${kind}` as const);

/** A value of a kind renamed: in the dictionary, on every run that carries it and in the segments' rules; false when nothing carries that name. */
export async function renameTagValue(folder: DataFolder, kind: string, from: string, to: string): Promise<boolean> {
  const file = await readRunTags(folder);
  const next = renameKindValue(file, kind, from, to);
  if (next === file) return false;
  await renameInRules(folder, ruleField(kind), from, to.trim());
  await writeRunTags(folder, next);
  return true;
}

/** A kind of the runner's own deleted, with its values on every run and in the segments' rules. */
export async function deleteTagKind(folder: DataFolder, kind: string): Promise<void> {
  await dropTagKindFromRules(folder, kind);
  await changeTags(folder, (f) => removeKind(f, kind));
}
