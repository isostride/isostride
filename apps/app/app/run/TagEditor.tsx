'use client';

import { useState } from 'react';
import { EditDialog } from '@/components';
import { NO_FOOT_POD, tagKindsOf, tagValue, withTagValue, type Gear, type RunTag, type RunTagsFile } from '@/lib/gear';
import { t } from '@/lib/i18n';

/**
 * What the runner says about one run: its title, the shoes worn when not those of the date, its pace's source, the
 * workout type, the technique cue, the runner's own kinds of tag and a note; on the Runs list and on the Run screen ("dolozenie
 * tagu, notatki jest dostepne tylko z widoku listy runs"), in the app's one editor, a dialog in the
 * middle of the screen (ADR "One way to add, edit and delete"): nothing saved before Save.
 */
export function TagEditor({ title, tag, gear, dictionary, onSave, onCancel }: {
  /** the run's name, for the dialog's title */
  title: string;
  tag: RunTag;
  gear: Gear[];
  dictionary: RunTagsFile['dictionary'];
  onSave: (t: RunTag) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<RunTag>(tag);
  const set = (k: keyof RunTag, v: string) => setDraft({ ...draft, [k]: v || undefined });
  return (
    <EditDialog kind="run" kindLabel={t('Tags and note')} title={title} onSave={() => onSave(draft)} onCancel={onCancel}>
      <label className="edit-field">{t('Title')}<input className="input" value={draft.title ?? ''} placeholder={t('e.g. COROS test')} onChange={(e) => set('title', e.target.value)} /></label>
      {/* A choice for every kind of tag: the two built-in ones (by the names the runner gave them) and the runner's own
          ("dodaj mi mozliwosc dokladania nowych typow tagow"), one value each. */}
      <div className="edit-row edit-kinds">
        {tagKindsOf(dictionary).map((k) => (
          <label key={k.id} className="edit-field">{k.own ?? (k.id === 'workoutType' ? t('Type') : t(k.name))}
            <select className="select" value={tagValue(draft, k.id) ?? ''} onChange={(e) => setDraft(withTagValue(draft, k.id, e.target.value || undefined))}>
              <option value="">–</option>
              {/* A value the run carries though gone from the list stays its choice. */}
              {[...new Set([...k.values, ...(tagValue(draft, k.id) ? [tagValue(draft, k.id)!] : [])])].map((v) => <option key={v}>{v}</option>)}
            </select>
          </label>
        ))}
      </div>
      <label className="edit-field">{t('Shoes worn')}
        <select className="select" value={draft.shoesOverride ?? ''} onChange={(e) => set('shoesOverride', e.target.value)}>
          <option value="">{t('As by the date')}</option>
          {gear.filter((g) => g.type === 'shoes').map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>
      {/* The source of the run's pace and distance (the runner's "daj mozliwosc nadpisania"): the pod of the date, another, or none. */}
      {(gear.some((g) => g.type === 'footPod') || draft.footPodOverride) && (
        <label className="edit-field">{t('Pace and distance from')}
          <select className="select" value={draft.footPodOverride ?? ''} onChange={(e) => set('footPodOverride', e.target.value)}>
            <option value="">{t('As by the date')}</option>
            {gear.filter((g) => g.type === 'footPod').map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            <option value={NO_FOOT_POD}>{t('The watch (no foot pod)')}</option>
          </select>
        </label>
      )}
      <label className="edit-field">{t('Note')}<textarea className="input" rows={3} value={draft.note ?? ''} onChange={(e) => set('note', e.target.value)} /></label>
    </EditDialog>
  );
}
