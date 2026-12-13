'use client';

import { useState } from 'react';
import { EditDialog } from '@/components';
import { t } from '@isostride/core/i18n';
import { copyWorkout, todayDay, type Anchors, type Workout } from '@isostride/core/plan';
import { SPORT_WORDS } from '@isostride/core/planner';
import { WorkoutEditor } from './WorkoutEditor';

/**
 * A workout of a day (of the calendar or of a plan) edited in the app's one editor (ADR "One way to add, edit and
 * delete"): its builder; a new one started from a workout of the library when the runner wants; the calendar's
 * moved by its day; Delete beside, asking first (the caller's onDelete does).
 */
export function WorkoutDialog({ title, initial, anchors, library, day, onSave, onDelete, onCancel }: {
  title: string;
  initial: Workout;
  anchors: Anchors;
  /** for a new one: the library it may start from */
  library?: Workout[];
  /** the day it is on, changed to move it; none for a day of a plan */
  day?: string;
  onSave: (w: Workout, day: string | undefined) => void;
  onDelete?: () => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [on, setOn] = useState(day);
  // Moved to today or later only; one of a day gone by is edited where it is.
  const today = todayDay();
  return (
    <EditDialog kind="workout" kindLabel={t('Workout')} title={title} wide canSave={on === undefined || on === day || on >= today} onCancel={onCancel} onDelete={onDelete}
      onSave={() => onSave({ ...draft, name: draft.name.trim() || t('Workout') }, on)}>
      {library && (
        <label className="field-col"><span className="muted small">{t('Start from the library')}</span>
          <select aria-label={t('A workout of the library')} value="" onChange={(e) => { const w = library.find((x) => x.id === e.target.value); if (w) setDraft(copyWorkout(w)); }}>
            <option value="">{library.length ? t('A workout of the library…') : t('The library is empty')}</option>
            {library.map((w) => <option key={w.id} value={w.id}>{w.name || t('Workout')} · {t(SPORT_WORDS[w.sport])}</option>)}
          </select>
        </label>
      )}
      <WorkoutEditor value={draft} onChange={setDraft} anchors={anchors} />
      {on !== undefined && (
        <label className="field-col narrow"><span className="muted small">{t('Day')}</span>
          <input type="date" min={day! < today ? undefined : today} value={on} onChange={(e) => e.target.value && setOn(e.target.value)} />
        </label>
      )}
    </EditDialog>
  );
}
