'use client';

import { useEffect, useRef, useState } from 'react';
import { EditButton, useConfirm, useFocusTrap } from '@/components';
import { COROS_STATE_WORDS, corosState, exportText, sendPlanned } from '@isostride/core/coros';
import { distanceUnit, number, t, tn, toDistance } from '@isostride/core/i18n';
import { duration } from '@isostride/core/format';
import {
  addPlanned, blankWorkout, complianceOf, copyWorkout, estimate, matchRuns, plannedOn, removePlanned, saveWorkout, todayDay, updatePlanned,
  type Anchors, type DoneRun, type PlanFile, type Planned,
} from '@isostride/core/plan';
import { withCoros } from './corosLink';
import { COMPLIANCE_WORDS, DAY_LONG, SPORT_WORDS, dayText, estimateText, loadUnit, stepsLine } from '@isostride/core/planner';
import { WorkoutDialog } from './WorkoutDialog';

/**
 * A day of the Log's plan (need "Training planner": workouts planned in the Log's calendar, the days ahead, and
 * for the days gone by the plan against what was done): its planned workouts, each with what it comes to and, on a day gone by, the run of the day
 * against it; each edited (moved by its day, removed) in the app's one editor, kept in the library or sent to COROS;
 * a workout new or of the library put on it, today or a day to come. A dialog over the Log; Esc or a click beside it closes it.
 */
export function PlanDay({ day, file, anchors, runs, onSave, onClose, demo }: {
  day: string; file: PlanFile; anchors: Anchors;
  /** the runs of this day */
  runs: DoneRun[];
  onSave: (next: PlanFile, from: PlanFile) => Promise<void>;
  onClose: () => void;
  /** the demo: COROS is off */
  demo: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box);
  const [confirmDialog, confirm] = useConfirm();
  /** the workout open in the editor: a planned one, or a new one (null) */
  const [editing, setEditing] = useState<Planned | null | undefined>(undefined);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = useRef(onClose);
  const open = useRef(false);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => { open.current = editing !== undefined; }, [editing]);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('button, select, input')?.focus();
    // The editor and a confirmation over the day catch their own Esc.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !open.current && !document.querySelector('[role="alertdialog"]')) close.current(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const today = todayDay();
  const planned = plannedOn(file, day);
  const matched = matchRuns(planned, runs, anchors);
  const unit = loadUnit(anchors);
  const send = async (p: Planned) => {
    setBusy(true);
    setStatus(await withCoros(async (call) => {
      const { file: next, report } = await sendPlanned(file, [p.id], call, today);
      await onSave(next, file);
      return exportText(report);
    }));
    setBusy(false);
  };

  if (editing !== undefined) {
    const p = editing;
    return (
      <>
        <WorkoutDialog title={p ? p.workout.name || t('Workout') : t('New workout')} initial={p ? structuredClone(p.workout) : blankWorkout()} anchors={anchors}
          library={p ? undefined : file.library} day={p ? p.day : undefined}
          onCancel={() => setEditing(undefined)}
          onSave={async (w, on) => { await onSave(p ? updatePlanned(file, p.id, { workout: w, day: on ?? p.day }) : addPlanned(file, day, w).file, file); setEditing(undefined); }}
          onDelete={p ? async () => {
            const onCoros = !!p.workout.coros?.idInPlan;
            if (!(await confirm({ title: t('Remove {name}?', { name: p.workout.name || t('this workout') }), message: onCoros ? t('It is removed here; on COROS remove it in the COROS app (its tools cannot remove a workout).') : t('It is removed from the calendar; the library keeps its own.'), confirm: t('Remove'), danger: true }))) return;
            await onSave(removePlanned(file, p.id), file);
            setEditing(undefined);
          } : undefined} />
        {confirmDialog}
      </>
    );
  }

  return (
    <div className="confirm-backdrop" onClick={onClose}>
      <div ref={box} className="measure-dialog plan-dialog" role="dialog" aria-modal="true" aria-labelledby="plan-day-title" onClick={(e) => e.stopPropagation()}>
        <div className="measure-head">
          <div>
            <h2 id="plan-day-title">{dayText(day, DAY_LONG)}</h2>
            <p className="muted small">{planned.length ? tn(planned.length, '{n} workout planned', '{n} workouts planned') : t('Nothing planned')}{runs.length ? ` · ${tn(runs.length, '{n} run this day', '{n} runs this day')}` : ''}</p>
          </div>
          <span className="spacer" />
          <button type="button" className="btn sm" onClick={onClose}>{t('Close')}</button>
        </div>
        {status && <p className="plan-status small" role="status">{status}</p>}
        <ul className="plan-list">
          {planned.map((p) => {
            const e = estimate(p.workout, anchors);
            const done = matched.get(p.id) ?? null;
            const c = complianceOf(p, e, done, today);
            const state = corosState(p.workout);
            return (
              <li key={p.id} className={`planned-card c-${c.status}`}>
                <div className="planned-card-head">
                  <b>{p.workout.name || t('Workout')}</b>
                  <span className="chip">{t(SPORT_WORDS[p.workout.sport])}</span>
                  <span className={`chip coros-${state}`}>{t(COROS_STATE_WORDS[state])}</span>
                  <span className="spacer" />
                  <span className={`compliance c-${c.status}`}>{t(COMPLIANCE_WORDS[c.status])}{c.ratio !== null ? ` · ${Math.round(c.ratio * 100)} %` : ''}</span>
                  <EditButton name={p.workout.name || t('Workout')} small onClick={() => setEditing(p)} />
                </div>
                {p.workout.sections.length > 0 && <p className="muted small planned-steps">{stepsLine(p.workout)}</p>}
                {p.workout.description && <p className="small planned-note">{p.workout.description}</p>}
                <p className="small tnum">
                  {t('Planned')}: {estimateText(e, unit)}
                  {done && <> · {t('Run')}: {number(toDistance(done.distance), 1)} {distanceUnit()} · {duration(done.duration)}</>}
                </p>
                <div className="planned-actions">
                  <button type="button" className="btn sm" disabled={busy} onClick={async () => { await onSave(saveWorkout(file, copyWorkout(p.workout)), file); setStatus(t('{name} kept in the library.', { name: p.workout.name })); }}>{t('Keep in the library')}</button>
                  <button type="button" className="btn sm" disabled={busy || demo || p.day < today} title={demo ? t('Off in the demo') : undefined} onClick={() => send(p)}>{state === 'changed' ? t('Send the change to COROS') : t('Send to COROS')}</button>
                </div>
              </li>
            );
          })}
        </ul>
        {/* Nothing new is planned on a day gone by. */}
        {day >= today && <div className="plan-add">
          <button type="button" className="btn primary" onClick={() => setEditing(null)}>{t('Plan a workout')}</button>
        </div>}
        {confirmDialog}
      </div>
    </div>
  );
}
