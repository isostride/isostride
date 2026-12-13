import { describe, expect, it } from 'vitest';
import { addKind, removeKind, renameKind, renameKindValue, tagKindsOf, tagValue, withKindValues, withTagValue, DEFAULT_DICTIONARY, type RunTagsFile } from '@isostride/core/gear';
import { filterFromStored, EMPTY_FILTER, renameInDefinitions, ruleOf, type BlockDefinition, type BlockInstance } from '@isostride/core/blocks';
import { matchesRunFilter } from '@isostride/core/detection';
import { contextFieldsOf, fieldLabel, fieldValue } from '@isostride/core/compare';
import type { IndexedRun } from '@isostride/core/kernel';

/**
 * Kinds of tag of the runner's own (new kinds of tag beside the two built in;
 * one value per run, usable everywhere the built-in ones are, and the built-in two kept but renamable).
 */
describe('Tag kinds of the runner', () => {
  const empty: RunTagsFile = { dictionary: { ...DEFAULT_DICTIONARY }, tags: {} };

  it('A kind added, renamed, given values and deleted with them; the built-in ones renamed, never deleted', () => {
    let f = addKind(empty, '  Surface ');
    const surface = tagKindsOf(f.dictionary).find((k) => !k.builtIn)!;
    expect(surface.own).toBe('Surface');
    // A name there already (any case) adds nothing.
    expect(addKind(f, 'surface')).toBe(f);
    expect(addKind(f, 'Workout type')).toBe(f);
    f = withKindValues(f, surface.id, () => ['road', 'trail']);
    f = { ...f, tags: { r1: withTagValue({}, surface.id, 'trail'), r2: { workoutType: 'easy' } } };
    expect(tagValue(f.tags.r1, surface.id)).toBe('trail');
    // A value renamed: in the list and on the runs.
    f = renameKindValue(f, surface.id, 'trail', 'gravel');
    expect(tagKindsOf(f.dictionary).find((k) => k.id === surface.id)!.values).toEqual(['road', 'gravel']);
    expect(f.tags.r1.extra).toEqual({ [surface.id]: 'gravel' });
    // The kind renamed keeps its id; a built-in one takes the runner's name, empty its own again.
    f = renameKind(f, surface.id, 'Ground');
    expect(tagKindsOf(f.dictionary).find((k) => k.id === surface.id)!.own).toBe('Ground');
    f = renameKind(f, 'workoutType', 'Session');
    expect(tagKindsOf(f.dictionary)[0].own).toBe('Session');
    expect(tagKindsOf(renameKind(f, 'workoutType', '').dictionary).find((k) => k.id === 'workoutType')!.own).toBeNull();
    // Deleted: gone from the kinds and from every run; a built-in one stays.
    const gone = removeKind(f, surface.id);
    expect(tagKindsOf(gone.dictionary).map((k) => k.id)).toEqual(['workoutType', 'techniqueCue']);
    expect(gone.tags.r1.extra).toBeUndefined();
    expect(removeKind(f, 'workoutType')).toBe(f);
  });

  it('A rule filters its runs by a kind; its values renamed in the rules', () => {
    const row = { id: 'r1', startTime: '2026-11-30T08:00:00Z', laps: 3, device: 'COROS', tags: { k1: 'trail' } } as unknown as IndexedRun;
    const rule = { ...ruleOf({ type: 'run' }), runs: filterFromStored({ tags: { k1: ['trail'] } }) };
    expect(matchesRunFilter(rule.runs, row)).toBe(true);
    expect(matchesRunFilter(filterFromStored({ tags: { k1: ['road'] } }), row)).toBe(false);
    // An empty list checks nothing.
    expect(matchesRunFilter(filterFromStored({ tags: { k1: [] } }), { ...row, tags: undefined })).toBe(true);
    const def = { id: 'd', name: 'Trail', origin: 'manual', status: 'active', createdAt: '', params: { type: 'rule', ...rule }, tolerances: {} } as unknown as BlockDefinition;
    const [renamed] = renameInDefinitions([def], 'tags.k1', 'trail', 'gravel');
    expect(renamed.params.type === 'rule' && renamed.params.runs.by).toEqual({ 'tag:k1': { in: ['gravel'] } });
  });

  it('A/B splits by a kind the efforts have, named as the runner named it', () => {
    const effort = (tags?: Record<string, string>) => ({ context: { run: { device: 'COROS', shoes: null, heartRateSource: 'wrist', workoutType: null, techniqueCue: null, tags } } }) as unknown as BlockInstance;
    const all = [effort({ k1: 'road' }), effort({ k1: 'trail' }), effort()];
    expect(contextFieldsOf(all)).toContain('tag:k1');
    // A link of before names the kind "tags.<id>".
    expect(fieldValue('tags.k1', all[1])).toBe('trail');
    expect(fieldValue('tag:k1', all[1])).toBe('trail');
    expect(fieldValue('tags.k1', all[2])).toBeNull();
    expect(fieldLabel('tags.k1', { k1: 'Surface' })).toBe('Surface');
    expect(fieldLabel('workoutType', { workoutType: 'Session' })).toBe('Session');
  });
});
