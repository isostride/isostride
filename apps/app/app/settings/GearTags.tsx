'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOpenFolder, runInWorker } from '@/lib/client';
import { BUILT_IN_KINDS, addKind, newKindId, suggestionsIn, newGearId, readGear, removeKind, renameKind, renameKindValue, tagKindsOf, withKindValues, writeGear, type Gear, type GearType, readRunTags, writeRunTags, type RunTagsFile, type TagKindInfo } from '@/lib/gear';
import { TAG, isSet, readDefinitions, renameInDefinitions, writeDefinitions } from '@/lib/blocks';
import { PATHS, readJson } from '@/lib/fs';
import { EditButton, EditDialog, notify, useConfirm } from '@/components';
import { locale, msg, number, t, tn } from '@/lib/i18n';
import type { RunsIndex } from '@/lib/kernel';

/** The kinds of gear, as keys shown with t(). */
const TYPE_LABEL: Record<GearType, string> = { shoes: msg('Shoes'), hrSensor: msg('Heart rate sensor') };

/**
 * The Gears and Tags tabs of Settings (requirement "Settings in tabs"): the register of shoes and
 * heart rate sensors with their dates of use, or the tag dictionary. A piece of gear or a tag can be
 * renamed (requirement "Gear and tags renamed"): the segments' rules that name it follow. Added,
 * edited and deleted as everything kept in the folder is (ADR "One way to add, edit and delete"):
 * the list offers Edit, which opens the editor in the middle of the screen with Delete (asking first),
 * Cancel and Save.
 */
export function GearTags({ part }: { part: 'gear' | 'tags' }) {
  const { folder, handle } = useOpenFolder();
  const [gear, setGear] = useState<Gear[]>([]);
  const [tags, setTags] = useState<RunTagsFile | null>(null);
  const [index, setIndex] = useState<RunsIndex | null | undefined>(undefined);
  const [draft, setDraft] = useState<Omit<Gear, 'id'>>({ name: '', type: 'shoes', from: '', to: null });
  // What was done, in the app's notice at the bottom right (the runner's "powinienes uzyc generycznej notyfikacji ktora juz jest .. prawy dolny rog"), not a banner over the page.
  const setSaved = (text: string) => notify({ text });
  /** the piece of gear being edited, with its fields as typed */
  const [editing, setEditing] = useState<Gear | null>(null);
  const [confirmDialog, confirm] = useConfirm();

  const load = useCallback(async () => {
    setGear(await readGear(folder));
    setTags(await readRunTags(folder));
    setIndex(await readJson<RunsIndex>(folder, PATHS.runsIndex));
  }, [folder]);
  useEffect(() => { load(); }, [load]);

  // Saves take their turn, and the list shows a save at once: the next one is built on it. Two pairs of
  // shoes or two tags added one after the other were each built on the list read before the first was
  // saved (its recompute still running), and the second wrote the first away.
  const turns = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);
  const inTurn = (work: () => Promise<void>): Promise<void> => {
    waiting.current++;
    const turn = turns.current.then(work).finally(async () => { if (--waiting.current === 0) await load(); });
    turns.current = turn.catch(() => undefined);
    return turn;
  };

  const saveGear = (next: Gear[], what: string) => {
    setGear(next);
    return inTurn(async () => {
      const before = new Map(((await readJson<RunsIndex>(folder, PATHS.runsIndex))?.runs ?? []).map((r) => [r.id, `${r.shoesId}|${r.hrSensorId}`]));
      await writeGear(folder, next);
      await runInWorker('context', handle);
      const after = await readJson<RunsIndex>(folder, PATHS.runsIndex);
      const changed = (after?.runs ?? []).filter((r) => before.get(r.id) !== `${r.shoesId}|${r.hrSensorId}`).length;
      setSaved(`${what} · ${tn(changed, '{n} run reassigned', '{n} runs reassigned')}`);
    });
  };

  // The change is made to the file as it is when its turn comes, not to the copy read when this screen
  // opened: written back whole, a note or a tag set on a run in another window meanwhile was gone.
  const saveTags = (change: (file: RunTagsFile) => RunTagsFile) => {
    if (tags) setTags(change(tags));
    return inTurn(async () => {
      await writeRunTags(folder, change(await readRunTags(folder)));
      await runInWorker('context', handle);
    });
  };
  const addTag = (kind: string, v: string) => saveTags((f) => withKindValues(f, kind, (vs) => [...new Set([...vs, v])]));

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const r of index?.runs ?? []) {
      for (const k of [r.shoesId, r.hrSensorId]) if (k) c.set(k, (c.get(k) ?? 0) + 1);
    }
    return c;
  }, [index]);
  /** The runs carrying each value of each kind of tag, by "<kind id>:<value>". */
  const tagCounts = useMemo(() => {
    const c = new Map<string, number>();
    for (const r of index?.runs ?? []) {
      const values: [string, string | null | undefined][] = [['workoutType', r.workoutType], ['techniqueCue', r.techniqueCue], ...Object.entries(r.tags ?? {})];
      for (const [k, v] of values) if (v) c.set(`${k}:${v}`, (c.get(`${k}:${v}`) ?? 0) + 1);
    }
    return c;
  }, [index]);

  const runs = index?.runs ?? [];
  const first = runs[0]?.startTime.slice(0, 10) ?? '2026-01-01';
  const last = runs[runs.length - 1]?.startTime.slice(0, 10) ?? new Date().toISOString().slice(0, 10);
  const t0 = new Date(first).getTime();
  const t1 = Math.max(new Date(last).getTime(), t0 + 86400000);
  const pos = (d: string) => Math.min(100, Math.max(0, ((new Date(d).getTime() - t0) / (t1 - t0)) * 100));

  const add = () => {
    if (!draft.name || !draft.from) return;
    saveGear([...gear, { ...draft, id: newGearId() }], t('Added {name}', { name: draft.name }));
    setDraft({ name: '', type: draft.type, from: '', to: null });
  };
  /** The rules of the segments that name what is renamed follow it. */
  const renameInRules = async (field: 'workoutTypes' | 'techniqueCues' | 'shoes' | 'heartRateSources' | `tags.${string}`, from: string, to: string) => {
    const defs = await readDefinitions(folder);
    const next = renameInDefinitions(defs, field, from, to);
    if (next.some((d, i) => d !== defs[i])) await writeDefinitions(folder, next);
  };
  /** The piece of gear edited saved: its name (the rules naming it follow) and its dates. */
  const saveEdit = async () => {
    if (!editing) return;
    const g = gear.find((x) => x.id === editing.id);
    const name = editing.name.trim();
    if (!g || !name || !editing.from) return;
    setEditing(null);
    if (name !== g.name) await renameInRules(g.type === 'shoes' ? 'shoes' : 'heartRateSources', g.name, name);
    await saveGear(gear.map((x) => (x.id === g.id ? { ...editing, name } : x)), name !== g.name ? t('Renamed {from} to {to}', { from: g.name, to: name }) : t('Updated {name}', { name: g.name }));
  };
  /** A kind's field in the rules: a built-in one's list, one of the runner's under tags. */
  // i18n-ignore: a key of a kind of tag, not a text
  const ruleField = (kind: string) => BUILT_IN_KINDS.find((k) => k.id === kind)?.list ?? (`tags.${kind}` as const);
  const renameTagTo = async (kind: string, from: string, to: string) => {
    if (!tags) return;
    if (renameKindValue(tags, kind, from, to) === tags) return;
    await renameInRules(ruleField(kind), from, to.trim());
    await saveTags((f) => renameKindValue(f, kind, from, to));
    setSaved(t('Renamed {from} to {to}', { from, to: to.trim() }));
  };
  const remove = async (g: Gear) => {
    const n = counts.get(g.id) ?? 0;
    if (!(await confirm({ title: t('Delete this gear?'), message: tn(n, '“{name}” goes from your gear; its {n} run no longer carry it.', '“{name}” goes from your gear; its {n} runs no longer carry it.', { name: g.name }), confirm: t('Delete'), danger: true }))) return;
    setEditing(null);
    await saveGear(gear.filter((x) => x.id !== g.id), t('Deleted {name}', { name: g.name }));
  };
  const removeTag = async (k: TagKindInfo, v: string) => {
    if (!tags) return;
    const kind = k.id;
    const n = tagCounts.get(`${kind}:${v}`) ?? 0;
    const goes = kind === 'workoutType' && !k.own ? t('“{name}” goes from the workout types to choose from.', { name: v }) : t('“{name}” goes from the values of {kind} to choose from.', { name: v, kind: kindName(k) });
    const kept = n ? tn(n, 'The {n} run tagged with it keep it until you change them.', 'The {n} runs tagged with it keep it until you change them.') : t('No run is tagged with it.');
    if (!(await confirm({ title: t('Delete this tag?'), message: `${goes} ${kept}`, confirm: t('Delete'), danger: true }))) return;
    await saveTags((f) => withKindValues(f, kind, (vs) => vs.filter((x) => x !== v)));
    setSaved(t('Deleted {name}', { name: v }));
  };

  // The kinds of tag (the runner's "dodaj mi mozliwosc dokladania nowych typow tagow ... teraz mam 2 hardcoded", 1 Dec 2026):
  // the built-in two renamed ("Zostają, można zmienić nazwę"), the runner's own added, renamed and deleted.
  const kindName = (k: TagKindInfo) => k.own ?? t(k.name);
  const [newKind, setNewKind] = useState('');
  /** the kind whose name is being edited, and the name as typed */
  const [kindEdit, setKindEdit] = useState<{ kind: TagKindInfo; name: string } | null>(null);
  const kindTaken = (name: string, except?: string) => !!tags && tagKindsOf(tags.dictionary).some((k) => k.id !== except && kindName(k).toLowerCase() === name.trim().toLowerCase());
  const addKindNamed = async () => {
    const name = newKind.trim();
    if (!name || kindTaken(name)) return;
    setNewKind('');
    // One id for the screen's copy and the file's: the change is made to both (the value added next goes to the same kind).
    const id = newKindId(tags!.dictionary);
    await saveTags((f) => addKind(f, name, [], id));
    setSaved(t('Added {name}', { name }));
  };
  /** A suggested kind added with its values, in the language in use. */
  const addSuggestedKind = async (k: { name: string; values: string[] }) => {
    const name = k.name;
    if (kindTaken(name)) return;
    const id = newKindId(tags!.dictionary);
    await saveTags((f) => addKind(f, name, k.values, id));
    setSaved(t('Added {name}', { name }));
  };
  const saveKind = async () => {
    if (!kindEdit) return;
    const { kind, name } = kindEdit;
    setKindEdit(null);
    if (kindTaken(name, kind.id) || (!kind.builtIn && !name.trim()) || name.trim() === kindName(kind)) return;
    await saveTags((f) => renameKind(f, kind.id, name));
    setSaved(name.trim() ? t('Renamed {from} to {to}', { from: kindName(kind), to: name.trim() }) : t('{name} has the app’s name again', { name: t(kind.name) }));
  };
  const deleteKind = async (k: TagKindInfo) => {
    if (!tags || k.builtIn) return;
    const runs = (index?.runs ?? []).filter((r) => r.tags?.[k.id]).length;
    const defs = await readDefinitions(folder);
    const using = defs.filter((d) => d.params.type === 'rule' && isSet(d.params.runs.by[TAG + k.id]));
    const message = [
      t('“{name}” and its values go from your tags.', { name: kindName(k) }),
      runs ? tn(runs, 'The {n} run tagged with it loses it.', 'The {n} runs tagged with it lose it.') : t('No run is tagged with it.'),
      using.length ? tn(using.length, 'The {n} segment that filters its runs by it no longer does.', 'The {n} segments that filter their runs by it no longer do.') : '',
    ].filter(Boolean).join(' ');
    setKindEdit(null);
    if (!(await confirm({ title: t('Delete this tag type?'), message, confirm: t('Delete'), danger: true }))) return;
    if (using.length) await writeDefinitions(folder, defs.map((d) => {
      if (d.params.type !== 'rule' || !d.params.runs.by[TAG + k.id]) return d;
      const rest = { ...d.params.runs.by };
      delete rest[TAG + k.id];
      return { ...d, params: { ...d.params, runs: { ...d.params.runs, by: rest } } };
    }));
    await saveTags((f) => removeKind(f, k.id));
    setSaved(t('Deleted {name}', { name: kindName(k) }));
  };

  return (
    <>
      {confirmDialog}

      {/* Drawn once the runs are read: the time line of the gear spans their dates, not a guess first (layout shift 0). */}
      {part === 'gear' && index !== undefined && <div className="card gear-card" role="region" aria-label={t('Gears')}>
        <h3 className="gear-title">{t('Gears')}</h3>
        <div className="gear-row gear-span muted">
          <span />
          <div><span>{first}</span><span>{last}</span></div>
        </div>
        {gear.length === 0 && <div className="muted" style={{ padding: '8px 0 16px' }}>{t('No gear yet. Add your shoes and heart rate sensors with the dates you used them; runs get them by date.')}</div>}
        {gear.map((g) => (
          <div key={g.id} className="gear-row">
            <div>
              {/* The name as text, wrapped when long ("nazwa sie nie miesci"). */}
              <div className="gear-name-row"><span aria-hidden="true">{g.type === 'shoes' ? '👟' : '♥'}</span><span className="gear-name-text">{g.name}</span></div>
              <div className="muted" style={{ fontSize: 12 }}>{tn(counts.get(g.id) ?? 0, '{n} run', '{n} runs')}</div>
            </div>
            <div>
              <div style={{ position: 'relative', height: 14, background: 'var(--surface-2)', borderRadius: 7 }}>
                <div style={{ position: 'absolute', left: `${pos(g.from)}%`, right: `${100 - pos(g.to ?? last)}%`, top: 0, bottom: 0, borderRadius: 7, background: g.type === 'shoes' ? 'var(--series-1)' : 'var(--err)', opacity: 0.85 }} />
              </div>
              <div className="gear-dates">
                <span className="muted small">{g.to ? t('from {from} to {to}', { from: g.from, to: g.to }) : t('from {from}', { from: g.from })}</span>
                {g.to === null && <span className="chip">{t('in use')}</span>}
                <span style={{ flex: 1 }} />
                <EditButton name={g.name} onClick={() => setEditing({ ...g })} />
              </div>
            </div>
          </div>
        ))}
        <form className="gear-add" aria-label={t('Add gear')} onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input className="input" aria-label={t('Gear name')} placeholder={t('Name, e.g. Shoes A')} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <select className="select" aria-label={t('Gear type')} value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as GearType })}>
            {(Object.keys(TYPE_LABEL) as GearType[]).map((type) => <option key={type} value={type}>{t(TYPE_LABEL[type])}</option>)}
          </select>
          <label className="muted">{t('from')} <input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></label>
          <label className="muted">{t('to')} <input type="date" value={draft.to ?? ''} onChange={(e) => setDraft({ ...draft, to: e.target.value || null })} /></label>
          <button type="submit" className="btn primary" disabled={!draft.name || !draft.from}>{t('Add gear')}</button>
        </form>
      </div>}
      {part === 'gear' && editing && (() => {
        const g = gear.find((x) => x.id === editing.id)!;
        return (
          <EditDialog kind="gear" kindLabel={t(TYPE_LABEL[g.type])} title={g.name} onSave={() => void saveEdit()} onCancel={() => setEditing(null)} onDelete={() => void remove(g)} canSave={!!editing.name.trim() && !!editing.from}>
            <label className="edit-field">{t('Name')}<input className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
            <span className="edit-hint">{tn(counts.get(g.id) ?? 0, '{n} run by its dates. Runs get the gear in use on their day.', '{n} runs by its dates. Runs get the gear in use on their day.')}</span>
            <div className="edit-row">
              <label className="edit-field">{t('In use from')}<input className="input" type="date" value={editing.from} onChange={(e) => setEditing({ ...editing, from: e.target.value })} /></label>
              <label className="edit-field">{t('To (empty: in use)')}<input className="input" type="date" value={editing.to ?? ''} onChange={(e) => setEditing({ ...editing, to: e.target.value || null })} /></label>
            </div>
          </EditDialog>
        );
      })()}

      {part === 'tags' && tags && (
        // Every kind of tag a card of its own across the page's width (the runner's "popracuj nad ekranem settings->tags"): its
        // name, whether it is the app's or the runner's, its values with their runs, a value added at its foot; a new kind last.
        <section className="tags-page" role="region" aria-label={t('Tags')}>
          <p className="muted small tags-intro">{t('Each kind of tag gives a run one value of it. Filter segments by them, split A/B by them, find runs by them.')}</p>
          <div className="tag-kinds">
            {tagKindsOf(tags.dictionary).map((k) => (
              <TagList key={k.id} label={kindName(k)} builtIn={k.builtIn} newLabel={t('New value of {kind}', { kind: kindName(k) })} values={k.values} counts={new Map(k.values.map((v) => [v, tagCounts.get(`${k.id}:${v}`) ?? 0]))}
                suggestions={k.builtIn ? suggestionsIn(locale())[k.id as 'workoutType' | 'techniqueCue'].filter((v) => !k.values.some((x) => x.toLowerCase() === v.toLowerCase())) : []}
                runs={(index?.runs ?? []).filter((r) => (k.id === 'workoutType' ? r.workoutType : k.id === 'techniqueCue' ? r.techniqueCue : r.tags?.[k.id])).length}
                onEditKind={() => setKindEdit({ kind: k, name: k.own ?? '' })}
                onAdd={(v) => addTag(k.id, v)} onRename={(from, to) => renameTagTo(k.id, from, to)} onDelete={(v) => void removeTag(k, v)} />
            ))}
            {/* A kind of the runner's own: named here, its values added in its card as the built-in ones'. */}
            <form className="card tag-kind-card tag-kind-new" aria-label={t('Add a tag type')} onSubmit={(e) => { e.preventDefault(); void addKindNamed(); }}>
              <h3>{t('New tag type')}</h3>
              <p className="muted small">{t('A kind of your own, e.g. surface, weather or company: its values added in its card.')}</p>
              <div className="tag-value-new">
                <input className="input" aria-label={t('Name of the new tag type')} placeholder={t('e.g. Surface')} value={newKind} aria-invalid={kindTaken(newKind)} onChange={(e) => setNewKind(e.target.value)} />
                <button type="submit" className="btn primary sm" disabled={!newKind.trim() || kindTaken(newKind)}>{t('Add type')}</button>
              </div>
              {kindTaken(newKind) && <span className="small zone-err">{t('There is a tag type “{name}” already.', { name: newKind.trim() })}</span>}
              {/* Kinds most runners keep, added with their values by a click; gone once added. */}
              {suggestionsIn(locale()).kinds.some((k) => !kindTaken(k.name)) && (
                <div className="tag-suggestions" role="group" aria-label={t('Suggested tag types')}>
                  <span className="muted small">{t('Suggestions')}</span>
                  {suggestionsIn(locale()).kinds.filter((k) => !kindTaken(k.name)).map((k) => (
                    <button key={k.name} type="button" className="tag-suggestion" aria-label={t('Add {name}', { name: k.name })} title={k.values.join(', ')} onClick={() => void addSuggestedKind(k)}>+ {k.name}</button>
                  ))}
                </div>
              )}
            </form>
          </div>
          {kindEdit && (
            <EditDialog kind="tag" kindLabel={t('Tag type')} title={kindName(kindEdit.kind)} onSave={() => void saveKind()} onCancel={() => setKindEdit(null)}
              onDelete={kindEdit.kind.builtIn ? undefined : () => void deleteKind(kindEdit.kind)} canSave={!kindTaken(kindEdit.name, kindEdit.kind.id) && (kindEdit.kind.builtIn || !!kindEdit.name.trim())}>
              <label className="edit-field">{t('Name')}<input className="input" value={kindEdit.name} placeholder={kindEdit.kind.builtIn ? t(kindEdit.kind.name) : undefined} aria-invalid={kindTaken(kindEdit.name, kindEdit.kind.id)} onChange={(e) => setKindEdit({ ...kindEdit, name: e.target.value })} /></label>
              {kindTaken(kindEdit.name, kindEdit.kind.id) ? <span className="edit-hint zone-err">{t('There is a tag type “{name}” already.', { name: kindEdit.name.trim() })}</span>
                : <span className="edit-hint">{kindEdit.kind.builtIn ? t('A tag type of the app: it can be renamed, not deleted. Empty: its own name.') : t('Its values on the runs and in the segments’ rules stay as they are.')}</span>}
            </EditDialog>
          )}
        </section>
      )}
    </>
  );
}

/**
 * A list of tags as chips: ✎ opens its editor in the middle of the screen, its name kept with Save or
 * Enter, left with Cancel or Esc, the tag deleted with Delete after asking (deleting is in the editor,
 * as for every list: "w samym edit jest usuwanie"); a name added with Add or Enter.
 */
function TagList({ label, builtIn, newLabel, values, counts, runs, suggestions = [], onAdd, onRename, onDelete, onEditKind }: { label: string; builtIn: boolean; newLabel: string; values: string[]; counts: Map<string, number>; /** the runs tagged with any of its values */ runs: number; /** values offered to add with a click */ suggestions?: string[]; onAdd: (v: string) => void; onRename: (from: string, to: string) => void; onDelete: (v: string) => void; /** the kind's own name edited */ onEditKind?: () => void }) {
  const [text, setText] = useState('');
  /** the tag being renamed, and its new name as typed */
  const [editing, setEditing] = useState<{ from: string; to: string } | null>(null);
  const taken = (name: string) => name.trim() !== editing?.from && values.includes(name.trim());
  const save = () => { if (editing && editing.to.trim() && !taken(editing.to)) onRename(editing.from, editing.to); setEditing(null); };
  const adding = text.trim() && !values.includes(text.trim());
  const add = () => { if (adding) { onAdd(text.trim()); setText(''); } };
  return (
    <section className="card tag-kind-card" role="group" aria-label={label}>
      <header className="tag-kind-head">
        <h3>{label}</h3>
        <span className={`figure-badge${builtIn ? '' : ' compared'}`}>{builtIn ? t('built-in') : t('yours')}</span>
        <span className="spacer" />
        <span className="muted small tnum">{tn(values.length, '{n} value', '{n} values')} · {tn(runs, '{n} run', '{n} runs')}</span>
        {onEditKind && <EditButton small name={label} onClick={onEditKind} />}
      </header>
      {editing && (
        <EditDialog kind="tag" kindLabel={label} title={editing.from} onSave={save} onCancel={() => setEditing(null)} onDelete={() => { const v = editing.from; setEditing(null); onDelete(v); }} canSave={!!editing.to.trim() && !taken(editing.to)}>
          <label className="edit-field">{t('Name')}<input className="input" value={editing.to} aria-invalid={taken(editing.to)} onChange={(e) => setEditing({ ...editing, to: e.target.value })} /></label>
          {taken(editing.to) ? <span className="edit-hint zone-err">{t('{list} has “{name}” already.', { list: label, name: editing.to.trim() })}</span>
            : <span className="edit-hint">{t('Runs tagged with it, and segments whose rules name it, take the new name.')}</span>}
        </EditDialog>
      )}
      {values.length ? (
        <ul className="tag-values">
          {values.map((v) => (
            <li key={v} className="tag-chip">
              <span className="tag-chip-name">{v}</span>
              <span className="tag-chip-count tnum" title={tn(counts.get(v) ?? 0, '{n} run', '{n} runs')}>{number(counts.get(v) ?? 0)}</span>
              <EditButton small name={v} onClick={() => setEditing({ from: v, to: v })} />
            </li>
          ))}
        </ul>
      ) : <p className="muted small tag-values-empty">{t('No values yet: add the first below.')}</p>}
      {/* What a built-in kind usually holds and this one does not yet: added with a click. */}
      {suggestions.length > 0 && (
        <div className="tag-suggestions" role="group" aria-label={t('Suggestions for {kind}', { kind: label })}>
          <span className="muted small">{t('Suggestions')}</span>
          {suggestions.map((v) => <button key={v} type="button" className="tag-suggestion" aria-label={t('Add {name}', { name: v })} onClick={() => onAdd(v)}>+ {v}</button>)}
        </div>
      )}
      <form className="tag-value-new" aria-label={t('Add to {list}', { list: label })} onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className="input" aria-label={newLabel} placeholder={t('New tag')} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn sm" disabled={!adding}>{t('Add')}</button>
      </form>
    </section>
  );
}
