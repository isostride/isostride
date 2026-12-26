'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { EditButton, EditDialog, useConfirm, useFocusTrap } from '@/components';
import { PinButton } from '../dashboard/PinButton';
import { readDefinitions, type BlockDefinition, type BlockInstancesFile } from '@isostride/core/blocks';
import { SAVED_PARAM, ANALYSIS_VIEWS, analysisChanged, viewsOf, withViews, type AnalysisView, parseItems, defaultAnalysisName, removeAnalysis, suggestAnalyses, suggestionId, upsertAnalysis, type AnalysisSuggestion, type SavedAnalysis } from '@isostride/core/compare';
import { date } from '@isostride/core/format';
import { changeSaved, readSaved } from '@isostride/core/edit';
import { PATHS, readJson, type DataFolder } from '@isostride/core/fs';
import { msg, number, t } from '@isostride/core/i18n';
import { segmentName } from '@isostride/core/compare';
import { readUnsaved, rememberSaved } from './unsaved';

/** The saved comparisons read, the segments kept with them known to the screen. */
async function readComparisons(folder: DataFolder): Promise<SavedAnalysis[]> {
  const list = await readSaved(folder, 'analyses');
  rememberSaved(list);
  return list;
}
/** The segments a link names that were not saved: kept with the comparison, as the link's code says nothing once the tab is closed. */
const unsavedOf = (query: string): Record<string, BlockDefinition> => Object.fromEntries(parseItems(new URLSearchParams(query).get('items')).flatMap((i) => { const d = i.kind === 'rule' ? readUnsaved(i.id) : null; return d ? [[i.id, d]] : []; }));

/** The link of a saved analysis, with its id, so the screen knows which one is open. */
const linkOf = (a: SavedAnalysis) => `${a.query}${a.query ? '&' : ''}${SAVED_PARAM}=${encodeURIComponent(a.id)}`;

/**
 * The runner's saved analyses, in the head of Analysis (the screen starts empty, but the runner
 * wants to save analyses; requirement "Saved analyses"):
 * Save analysis, which asks for a name in the app and keeps what the
 * screen shows (its segments and runs, metrics, tab) in the data folder; an open analysis is saved
 * again in place or as a new one, or deleted.
 */
export function SavedAnalyses({ folder, query, labels, hasItems, onOpen }: {
  folder: DataFolder;
  /** the screen's link now */
  query: string;
  /** the names of the items shown, for the name offered */
  labels: string[];
  hasItems: boolean;
  /** shows a link of Analysis */
  onOpen: (query: string) => void;
}) {
  const [list, setList] = useState<SavedAnalysis[]>([]);
  const [dialog, setDialog] = useState(false);
  const [confirmDialog, confirm] = useConfirm();
  const load = useCallback(async () => setList(await readComparisons(folder)), [folder]);
  const openId = new URLSearchParams(query).get(SAVED_PARAM);
  // Read again whenever another analysis is opened: one added from the list below (a suggestion) is known here as saved.
  useEffect(() => { load().catch(() => setList([])); }, [load, openId]);

  const current = list.find((a) => a.id === openId) ?? null;
  const changed = analysisChanged(current, query);

  const save = async (name: string, asNew: boolean, views: AnalysisView[], description: string) => {
    let saved: SavedAnalysis | null = null;
    setList(await changeSaved(folder, 'analyses', (now) => { const r = upsertAnalysis(now, { id: asNew ? undefined : current?.id, name, query: withViews(query, views), description, segments: unsavedOf(query) }); saved = r.saved; return r.list; }));
    setDialog(false);
    if (saved) onOpen(linkOf(saved));
  };
  const remove = async () => {
    if (!current || !(await confirm({ title: t('Delete this comparison?'), message: t('“{name}” goes from your saved comparisons. The segments and runs in it stay.', { name: current.name }), confirm: t('Delete'), danger: true }))) return;
    setList(await changeSaved(folder, 'analyses', (now) => removeAnalysis(now, current.id)));
    setDialog(false);
    const q = new URLSearchParams(query);
    q.delete(SAVED_PARAM);
    onOpen(q.toString());
  };

  return (
    <div className="saved-analyses">
      {/* No list to open one from here (it made little sense): the saved analyses are listed on the empty screen, each opened by its row. */}
      {/* Nothing to save, no button (a disabled one is only noise on the empty screen). */}
      {(hasItems || current) && <button type="button" className="btn" onClick={() => setDialog(true)}>
        {current ? (changed ? t('Save changes…') : t('Saved')) : t('Save comparison')}
      </button>}
      {dialog && <SaveDialog query={query} current={current} changed={changed} offered={current?.name ?? defaultAnalysisName(labels)} onSave={save} onDelete={remove} onClose={() => setDialog(false)} />}
      {confirmDialog}
    </div>
  );
}

/** The name of the analysis asked in the app: Save (in place, for the one open) or Save as new; Delete for the one open. */
function SaveDialog({ query, current, changed, offered, onSave, onDelete, onClose }: {
  query: string; current: SavedAnalysis | null; changed: boolean; offered: string;
  onSave: (name: string, asNew: boolean, views: AnalysisView[], description: string) => void; onDelete: () => void; onClose: () => void;
}) {
  const [name, setName] = useState(offered);
  const [description, setDescription] = useState(current?.description ?? '');
  const [views, setViews] = useState<AnalysisView[]>(() => viewsOf(query));
  const viewsChanged = views.join() !== viewsOf(query).join();
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLFormElement>(null);
  useFocusTrap(box);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    input.current?.select();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  return (
    <div className="confirm-backdrop" onClick={onClose}>
      <form ref={box} className="confirm-dialog save-dialog" role="dialog" aria-modal="true" aria-label={t('Save comparison')} onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); onSave(name, !current, views, description); }}>
        <h2>{current ? t('Save this comparison') : t('Save comparison')}</h2>
        <p>{t('What is shown (its segments and runs, metrics and tab) is kept in your data folder under this name, to open again from the list.')}</p>
        <label className="edit-field save-name"><span>{t('Name')}</span><input ref={input} value={name} onChange={(e) => setName(e.target.value)} aria-label={t('Name of the comparison')} /></label>
        <label className="edit-field save-name"><span>{t('Description')}</span><textarea className="input analysis-desc-input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('What this comparison shows, and why you keep it')} aria-label={t('Description of the comparison')} /></label>
        <ViewsPick views={views} onChange={setViews} />
        <div className="confirm-actions">
          {current && <button type="button" className="btn danger" onClick={onDelete}>{t('Delete')}</button>}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>{t('Cancel')}</button>
          {current && <button type="button" className="btn" onClick={() => onSave(name, true, views, description)}>{t('Save as new')}</button>}
          <button type="submit" className="btn primary" disabled={!!current && !changed && !viewsChanged && name.trim() === current.name && description.trim() === (current.description ?? '')}>{current ? t('Save') : t('Save comparison')}</button>
        </div>
      </form>
    </div>
  );
}

/**
 * The saved analyses on the empty Analysis screen (the runner wanted this list on the
 * Analysis screen on entering it): each with what it holds and when it was
 * saved, opened by a click on its row (no Open button: the row itself opens), with
 * Edit (a saved one is opened and edited; ADR "One way to add, edit and delete"), which renames it
 * in its dialog or deletes it after asking; nothing when none is saved.
 */
export function SavedList({ folder, onOpen, empty }: { folder: DataFolder; onOpen: (query: string) => void; /** shown once read when none is saved */ empty?: ReactNode }) {
  const [list, setList] = useState<SavedAnalysis[] | null>(null);
  /** the analysis being edited, with its name as typed */
  const [editing, setEditing] = useState<{ id: string; name: string; views: AnalysisView[]; description: string } | null>(null);
  const [confirmDialog, confirm] = useConfirm();
  useEffect(() => {
    readComparisons(folder).then(setList).catch(() => setList([]));
  }, [folder]);
  // The runner's segments and their efforts, for the analyses suggested (a few defaults to add, as with
  // the tags, e.g. compare shoes).
  const [segments, setSegments] = useState<{ defs: BlockDefinition[]; instances: NonNullable<BlockInstancesFile['instances']> } | null>(null);
  useEffect(() => {
    Promise.all([readDefinitions(folder), readJson<BlockInstancesFile>(folder, PATHS.blockInstances)])
      .then(([defs, f]) => setSegments({ defs: defs.filter((d) => d.status === 'active'), instances: f?.instances ?? [] }))
      .catch(() => setSegments(null));
  }, [folder]);
  const suggestions: AnalysisSuggestion[] = list && segments ? suggestAnalyses(segments.instances, segments.defs.map((d) => d.id), list.map((a) => a.id)) : [];
  const nameOf = (s: AnalysisSuggestion) => { const d = segments?.defs.find((x) => x.id === s.segmentId); return d ? segmentName(d) : ''; };
  /** A suggestion made a saved analysis, named with its segment; gone from the suggestions while it is saved. */
  const addSuggested = async (s: AnalysisSuggestion) => {
    const name = [t(s.name), nameOf(s)].filter(Boolean).join(' · ');
    setList(await changeSaved(folder, 'analyses', (now) => upsertAnalysis(now, { id: suggestionId(s.key), name, query: s.query, description: t(s.about) }).list));
  };
  const offered = suggestions.length > 0 && (
    // As the suggested tags: a dashed chip each, added with a click, its segment and what it shows in its title.
    <div className="tag-suggestions saved-suggestions" role="group" aria-label={t('Suggested comparisons')}>
      <span className="muted small">{t('Suggestions')}</span>
      {suggestions.map((s) => (
        <button key={s.key} type="button" className="tag-suggestion" aria-label={t('Add {name}', { name: t(s.name) })} title={`${t(s.about)} · ${nameOf(s)}`} onClick={() => void addSuggested(s)}>+ {t(s.name)}</button>
      ))}
    </div>
  );
  /** Renamed: the name typed, what it holds as it was. */
  const rename = async () => {
    const name = editing?.name.trim();
    if (!list || !editing || !name) return;
    setEditing(null);
    const description = editing.description.trim();
    setList(await changeSaved(folder, 'analyses', (now) => now.map((x) => {
      if (x.id !== editing.id) return x;
      const next: SavedAnalysis = { ...x, name, query: withViews(x.query, editing.views) };
      if (description) next.description = description; else delete next.description;
      return next;
    })));
  };
  /** Deleted from its editor, once confirmed in the app. */
  const remove = async (a: SavedAnalysis) => {
    if (!list || !(await confirm({ title: t('Delete this comparison?'), message: t('“{name}” goes from your saved comparisons. The segments and runs in it stay.', { name: a.name }), confirm: t('Delete'), danger: true }))) return;
    setEditing(null);
    setList(await changeSaved(folder, 'analyses', (now) => removeAnalysis(now, a.id)));
  };
  // None saved: what may be added, in a card of its own (not the list of the saved ones).
  if (!list?.length) return <>{list && empty}{offered && <div className="card saved-list saved-offer">{offered}</div>}{confirmDialog}</>;
  return (
    // A table of the app's own: a head, a row for each, the name opening it (the bare table had no head and looked poor).
    <section className="card saved-list" aria-label={t('Your saved comparisons')}>
      <h2 className="chart-title">{t('Saved comparisons')} <span className="muted">· {list.length}</span></h2>
      <table className="data saved-table" aria-label={t('Saved comparisons')}>
        <thead><tr><th>{t('Comparison')}</th><th className="num">{t('Segments and runs')}</th><th className="num">{t('Saved')}</th><th><span className="sr-only">{t('Edit')}</span></th></tr></thead>
        <tbody>
          {list.map((a) => (
            // The whole row opens it, as on the Segments screen; Edit only edits.
            <tr key={a.id} className="row saved-item" onClick={() => onOpen(linkOf(a))}>
              <td>
                <button type="button" className="saved-row" aria-label={t('Open {name}', { name: a.name })} onClick={(e) => { e.stopPropagation(); onOpen(linkOf(a)); }}>{a.name}</button>
                {a.description && <div className="saved-desc muted small">{a.description}</div>}
              </td>
              <td className="num tnum">{number(parseItems(new URLSearchParams(a.query).get('items')).length)}</td>
              <td className="num tnum muted">{date(a.savedAt)}</td>
              <td className="row-actions" onClick={(e) => e.stopPropagation()}><PinButton inline folder={folder} kind="analysis" target={a.id} name={a.name} /><EditButton name={a.name} onClick={() => setEditing({ id: a.id, name: a.name, views: viewsOf(a.query), description: a.description ?? '' })} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {offered}
      {editing && (() => {
        const a = list.find((x) => x.id === editing.id)!;
        return (
          <EditDialog kind="analysis" kindLabel={t('Saved comparison')} title={a.name} onSave={() => void rename()} onCancel={() => setEditing(null)} onDelete={() => void remove(a)} canSave={!!editing.name.trim()}>
            <label className="edit-field">{t('Name')}<input className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
            <label className="edit-field">{t('Description')}<textarea className="input analysis-desc-input" rows={3} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} placeholder={t('What this comparison shows, and why you keep it')} /></label>
            <ViewsPick views={editing.views} onChange={(views) => setEditing({ ...editing, views })} />
          </EditDialog>
        );
      })()}
      {confirmDialog}
    </section>
  );
}

/** The names of the views, as Compare's tabs name them. */
const VIEW_NAMES: Record<AnalysisView, string> = { time: msg('Over time'), dist: msg('Distribution'), rel: msg('Relation') };

/**
 * The views an analysis makes sense in, chosen when it is saved or edited (views that make no sense for an analysis
 * can be greyed out): those left out greyed out on its tabs; the last one stays.
 */
function ViewsPick({ views, onChange }: { views: AnalysisView[]; onChange: (views: AnalysisView[]) => void }) {
  return (
    <fieldset className="views-pick">
      <legend>{t('Views')}</legend>
      <p className="muted small">{t('The views this comparison makes sense in; the others are greyed out.')}</p>
      {ANALYSIS_VIEWS.map((v) => {
        const on = views.includes(v);
        return (
          <label key={v} className="views-pick-row">
            <input type="checkbox" checked={on} disabled={on && views.length === 1} onChange={() => onChange(on ? views.filter((x) => x !== v) : ANALYSIS_VIEWS.filter((x) => x === v || views.includes(x)))} /> {t(VIEW_NAMES[v])}
          </label>
        );
      })}
    </fieldset>
  );
}
