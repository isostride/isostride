'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { EditButton, EditDialog, useConfirm, useFocusTrap } from '@/components';
import { PinButton } from '../dashboard/PinButton';
import { date } from '@/lib/format';
import { SAVED_PARAM, analysisChanged, removeAnalysis, upsertAnalysis, type SavedAnalysesFile, type SavedAnalysis } from '@/lib/compare';
import { PATHS, readJson, writeJson, type DataFolder } from '@/lib/fs';
import { t } from '@/lib/i18n';
import { PIVOT_SUGGESTIONS, pivotSuggestionId, type PivotSuggestion } from './suggested';

/** The link of a saved pivot, with its id, so the screen knows which one is open. */
const linkOf = (a: SavedAnalysis) => `${a.query}${a.query ? '&' : ''}${SAVED_PARAM}=${encodeURIComponent(a.id)}`;

/** Changes the saved pivots as the file holds them now, and writes them. */
async function change(folder: DataFolder, f: (now: SavedAnalysis[]) => SavedAnalysis[]): Promise<SavedAnalysis[]> {
  const next = f((await readJson<SavedAnalysesFile>(folder, PATHS.pivots))?.analyses ?? []);
  await writeJson(folder, PATHS.pivots, { analyses: next } satisfies SavedAnalysesFile);
  return next;
}

/**
 * Save analysis, in the head of a pivot (requirement "Saved pivots"): what the pivot shows (its rows,
 * columns, values, filter and the value charted, as its link carries them) kept under a name and a
 * description in the data folder (user/pivots.json, apart from Compare's analyses), opened again from
 * the list Analysis opens with; the one open saved again in place or as a new one, or deleted.
 */
export function SavedPivots({ folder, query, offered, onOpen }: {
  folder: DataFolder;
  /** the screen's link now */
  query: string;
  /** the name a new one is offered */
  offered: string;
  /** shows a link of Analysis */
  onOpen: (query: string) => void;
}) {
  const [list, setList] = useState<SavedAnalysis[]>([]);
  const [dialog, setDialog] = useState(false);
  const [confirmDialog, confirm] = useConfirm();
  const openId = new URLSearchParams(query).get(SAVED_PARAM);
  const load = useCallback(async () => setList((await readJson<SavedAnalysesFile>(folder, PATHS.pivots))?.analyses ?? []), [folder]);
  useEffect(() => { load().catch(() => setList([])); }, [load, openId]);
  const current = list.find((a) => a.id === openId) ?? null;
  const changed = analysisChanged(current, query);

  const save = async (name: string, asNew: boolean, description: string) => {
    let saved: SavedAnalysis | null = null;
    setList(await change(folder, (now) => { const r = upsertAnalysis(now, { id: asNew ? undefined : current?.id, name, query, description }); saved = r.saved; return r.list; }));
    setDialog(false);
    if (saved) onOpen(linkOf(saved));
  };
  const remove = async () => {
    if (!current || !(await confirm({ title: t('Delete this pivot?'), message: t('“{name}” goes from your saved pivots. Your runs and measurements stay.', { name: current.name }), confirm: t('Delete'), danger: true }))) return;
    setList(await change(folder, (now) => removeAnalysis(now, current.id)));
    setDialog(false);
    const q = new URLSearchParams(query);
    q.delete(SAVED_PARAM);
    onOpen(q.toString());
  };

  return (
    <div className="saved-analyses">
      <button type="button" className="btn" onClick={() => setDialog(true)}>{current ? (changed ? t('Save changes…') : t('Saved')) : t('Save pivot')}</button>
      {dialog && <SaveDialog current={current} changed={changed} offered={current?.name ?? offered} onSave={save} onDelete={remove} onClose={() => setDialog(false)} />}
      {confirmDialog}
    </div>
  );
}

function SaveDialog({ current, changed, offered, onSave, onDelete, onClose }: {
  current: SavedAnalysis | null; changed: boolean; offered: string;
  onSave: (name: string, asNew: boolean, description: string) => void; onDelete: () => void; onClose: () => void;
}) {
  const [name, setName] = useState(offered);
  const [description, setDescription] = useState(current?.description ?? '');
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
  const same = !!current && !changed && name.trim() === current.name && description.trim() === (current.description ?? '');
  return (
    <div className="confirm-backdrop" onClick={onClose}>
      <form ref={box} className="confirm-dialog save-dialog" role="dialog" aria-modal="true" aria-label={t('Save pivot')} onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); onSave(name, !current, description); }}>
        <h2>{current ? t('Save this pivot') : t('Save pivot')}</h2>
        <p>{t('The pivot as it is set (its rows, columns, values and filter) is kept in your data folder under this name, to open again from the list.')}</p>
        <label className="edit-field save-name"><span>{t('Name')}</span><input ref={input} value={name} onChange={(e) => setName(e.target.value)} aria-label={t('Name of the pivot')} /></label>
        <label className="edit-field save-name"><span>{t('Description')}</span><textarea className="input analysis-desc-input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('What this pivot shows, and why you keep it')} aria-label={t('Description of the pivot')} /></label>
        <div className="confirm-actions">
          {current && <button type="button" className="btn danger" onClick={onDelete}>{t('Delete')}</button>}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>{t('Cancel')}</button>
          {current && <button type="button" className="btn" onClick={() => onSave(name, true, description)}>{t('Save as new')}</button>}
          <button type="submit" className="btn primary" disabled={same}>{current ? t('Save') : t('Save pivot')}</button>
        </div>
      </form>
    </div>
  );
}

/**
 * The saved pivots, the screen Analysis opens with (as Compare's saved analyses): each with its levels
 * of rows and of columns and when it was saved, opened by a click on its row, with Edit, which renames
 * it or changes its description in its dialog, or deletes it after asking; `empty` once read when none
 * is saved.
 */
export function SavedPivotList({ folder, levels, onOpen, empty }: {
  folder: DataFolder;
  /** the levels of rows and of columns of a saved pivot, in words */
  levels: (query: string) => { rows: string; cols: string };
  onOpen: (query: string) => void;
  empty: ReactNode;
}) {
  const [list, setList] = useState<SavedAnalysis[] | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string; description: string } | null>(null);
  const [confirmDialog, confirm] = useConfirm();
  useEffect(() => {
    readJson<SavedAnalysesFile>(folder, PATHS.pivots).then((f) => setList(f?.analyses ?? [])).catch(() => setList([]));
  }, [folder]);
  if (!list) return null;
  /** A suggestion made a saved pivot, under its own id: gone from the suggestions while it is saved. */
  const addSuggested = async (s: PivotSuggestion) => {
    setList(await change(folder, (now) => upsertAnalysis(now, { id: pivotSuggestionId(s.key), name: t(s.name), query: s.query, description: t(s.about) }).list));
  };
  const suggestions = PIVOT_SUGGESTIONS.filter((s) => !list.some((a) => a.id === pivotSuggestionId(s.key)));
  const offered = suggestions.length > 0 && (
    // As Compare's suggested analyses: a dashed chip each, kept with a click, what it shows in its title.
    <div className="tag-suggestions saved-suggestions" role="group" aria-label={t('Suggested pivots')}>
      <span className="muted small">{t('Suggestions')}</span>
      {suggestions.map((s) => (
        <button key={s.key} type="button" className="tag-suggestion" aria-label={t('Add {name}', { name: t(s.name) })} title={t(s.about)} onClick={() => void addSuggested(s)}>+ {t(s.name)}</button>
      ))}
    </div>
  );
  // None saved: what may be kept, in a card of its own.
  if (!list.length) return <>{empty}{offered && <div className="card saved-list saved-offer">{offered}</div>}</>;
  const rename = async () => {
    const name = editing?.name.trim();
    if (!editing || !name) return;
    setEditing(null);
    const description = editing.description.trim();
    setList(await change(folder, (now) => now.map((x) => {
      if (x.id !== editing.id) return x;
      const next: SavedAnalysis = { ...x, name };
      if (description) next.description = description; else delete next.description;
      return next;
    })));
  };
  const remove = async (a: SavedAnalysis) => {
    if (!(await confirm({ title: t('Delete this pivot?'), message: t('“{name}” goes from your saved pivots. Your runs and measurements stay.', { name: a.name }), confirm: t('Delete'), danger: true }))) return;
    setEditing(null);
    setList(await change(folder, (now) => removeAnalysis(now, a.id)));
  };
  return (
    <section className="card saved-list" aria-label={t('Your saved pivots')}>
      <h2 className="chart-title">{t('Saved pivots')} <span className="muted">· {list.length}</span></h2>
      <table className="data saved-table" aria-label={t('Saved pivots')}>
        <thead><tr><th>{t('Pivot')}</th><th>{t('Rows')}</th><th>{t('Columns')}</th><th className="num">{t('Saved')}</th><th><span className="sr-only">{t('Pin and edit')}</span></th></tr></thead>
        <tbody>
          {list.map((a) => {
            const l = levels(a.query);
            return (
              // The whole row opens it; Edit only edits.
              <tr key={a.id} className="row saved-item" onClick={() => onOpen(linkOf(a))}>
                <td>
                  <button type="button" className="saved-row" aria-label={t('Open {name}', { name: a.name })} onClick={(e) => { e.stopPropagation(); onOpen(linkOf(a)); }}>{a.name}</button>
                  {a.description && <div className="saved-desc muted small">{a.description}</div>}
                </td>
                <td className="muted">{l.rows || '–'}</td>
                <td className="muted">{l.cols || '–'}</td>
                <td className="num tnum muted">{date(a.savedAt)}</td>
                <td className="row-actions" onClick={(e) => e.stopPropagation()}><PinButton inline folder={folder} kind="saved-pivot" target={a.id} name={a.name} /><EditButton name={a.name} onClick={() => setEditing({ id: a.id, name: a.name, description: a.description ?? '' })} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {offered}
      {editing && (() => {
        const a = list.find((x) => x.id === editing.id)!;
        return (
          <EditDialog kind="analysis" kindLabel={t('Saved pivot')} title={a.name} onSave={() => void rename()} onCancel={() => setEditing(null)} onDelete={() => void remove(a)} canSave={!!editing.name.trim()}>
            <label className="edit-field">{t('Name')}<input className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
            <label className="edit-field">{t('Description')}<textarea className="input analysis-desc-input" rows={3} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} placeholder={t('What this pivot shows, and why you keep it')} /></label>
          </EditDialog>
        );
      })()}
      {confirmDialog}
    </section>
  );
}
