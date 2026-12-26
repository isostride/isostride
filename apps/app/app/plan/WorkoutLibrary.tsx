'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { notify, useConfirm } from '@/components';
import { encodeRule, ruleOf } from '@isostride/core/blocks';
import { COROS_STATE_WORDS, corosState, exportText, sendWorkout } from '@isostride/core/coros';
import { t } from '@isostride/core/i18n';
import { WORKOUT_TOLERANCE, addPlanned, blankWorkout, comparable, copyWorkout, dayAfter, estimate, removeWorkout, saveWorkout, todayDay, workoutLayout, type Anchors, type PlanFile, type Workout } from '@isostride/core/plan';
import { starterWorkouts } from '@isostride/core/planner';
import { withCoros } from './corosLink';
import { useDraft, usePlanner } from './usePlanner';
import { SPORT_WORDS, dayText, estimateText, loadUnit, stepsLine } from '@isostride/core/planner';
import { WorkoutEditor } from './WorkoutEditor';

/**
 * The library of workouts, the Workouts screen of the side menu (the runner asked for building and managing workouts, then
 * for Workouts in the side menu, in the order Plan, Workouts, Segments): built, kept and put on a day there; the
 * Plan screen keeps the plans of weeks.
 */
export function WorkoutLibrary() {
  const planner = usePlanner();
  return <section className="workout-library" aria-label={t('Workouts')}>{planner.file && planner.anchors && <WorkoutsTab file={planner.file} anchors={planner.anchors} save={planner.save} demo={planner.demo} />}</section>;
}

/** The library: its workouts at the left, the one open in the builder at the right, put on a day or sent to COROS from there. */
function WorkoutsTab({ file, anchors, save, demo }: { file: PlanFile; anchors: Anchors; save: (next: PlanFile, from: PlanFile) => Promise<void>; demo: boolean }) {
  const [confirmDialog, confirm] = useConfirm();
  // A workout asked for by the link (one saved from a run on its screen) open first.
  const asked = useSearchParams().get('workout');
  const { open, draft, setDraft, stored, choose, dirty } = useDraft(file.library, (d) => confirm({ title: t('Discard the changes to {name}?', { name: d.name || t('Workout') }), message: t('They are not saved: Save keeps them.'), confirm: t('Discard'), danger: true }), asked);
  const [day, setDay] = useState(dayAfter(todayDay(), 1));
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const unit = loadUnit(anchors);
  const keep = async () => {
    if (!draft) return;
    const w = { ...draft, name: draft.name.trim() || t('Workout') };
    setDraft(w);
    await save(saveWorkout(file, w), file);
  };
  const shown = file.library.filter((w) => !q.trim() || `${w.name} ${w.description}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="plan-split">
      <section className="card plan-library" aria-label={t('Library')}>
        <div className="plan-library-head">
          <input type="search" aria-label={t('Search the library')} placeholder={t('Search the library…')} value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="button" className="btn primary sm" onClick={() => choose(blankWorkout())}>{t('New workout')}</button>
        </div>
        {!file.library.length && (
          <div className="muted small plan-empty">
            <p>{t('No workouts yet: build one, start from four common ones, or import yours from COROS in Settings, Data.')}</p>
            <button type="button" className="btn sm" onClick={async () => { const ws = starterWorkouts(); await save({ ...file, library: [...file.library, ...ws] }, file); void choose(ws[0], true); }}>{t('Add an easy run, a tempo run, intervals and a long run')}</button>
          </div>
        )}
        <ul className="plan-items">
          {shown.map((w) => {
            const e = estimate(w, anchors);
            const state = corosState(w);
            return (
              <li key={w.id}>
                <button type="button" className={`plan-item ${open === w.id ? 'on' : ''}`} aria-current={open === w.id || undefined} onClick={() => choose(w)}>
                  <span className="plan-item-head"><b>{w.name || t('Workout')}</b><span className={`dot coros-${state}`} title={t(COROS_STATE_WORDS[state])} /></span>
                  <span className="muted small">{t(SPORT_WORDS[w.sport])} · {estimateText(e, unit)}</span>
                  {w.sections.length > 0 && <span className="muted small plan-item-steps">{stepsLine(w)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="card plan-editor" aria-label={t('Workout')}>
        {!draft ? <p className="muted plan-empty">{t('Pick a workout of the library, or make a new one.')}</p> : (
          <>
            <WorkoutEditor value={draft} onChange={setDraft} anchors={anchors} />
            <div className="plan-foot">
              {stored && <button type="button" className="btn danger" onClick={async () => {
                if (!(await confirm({ title: t('Delete {name}?', { name: stored.name || t('Workout') }), message: t('It leaves the library; the days it was put on keep their own copies.'), confirm: t('Delete'), danger: true }))) return;
                await save(removeWorkout(file, stored.id), file);
                void choose(file.library.find((w) => w.id !== stored.id) ?? null, true);
              }}>{t('Delete')}</button>}
              {/* A new workout not saved yet: let go at once, nothing of it in the library. */}
              {!stored && <button type="button" className="btn danger" title={t('Not saved: it leaves nothing in the library')} onClick={() => void choose(null, true)}>{t('Discard')}</button>}
              {stored && <button type="button" className="btn" onClick={async () => { const c = { ...copyWorkout(draft), name: t('{name} (copy)', { name: draft.name }) }; await save(saveWorkout(file, c), file); void choose(c, true); }}>{t('Duplicate')}</button>}
              {stored && <CompareDone workout={stored} />}
              <span className="spacer" />
              <label className="small">{t('On')} <input type="date" aria-label={t('The day to put it on')} min={todayDay()} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
              <button type="button" className="btn" disabled={day < todayDay()} onClick={async () => { await save(addPlanned(saveWorkout(file, draft), day, draft).file, file); notify({ text: t('{name} planned on {day}.', { name: draft.name || t('Workout'), day: dayText(day, { day: 'numeric', month: 'long' }) }) }); }}>{t('Put on the day')}</button>
              <button type="button" className="btn" disabled={busy || demo || !stored} title={demo ? t('Off in the demo') : !stored ? t('Save it first') : undefined} onClick={async () => {
                setBusy(true);
                notify({ text: await withCoros(async (call) => {
                  const { file: next, report } = await sendWorkout(saveWorkout(file, draft), draft.id, call);
                  await save(next, file);
                  setDraft(structuredClone(next.library.find((w) => w.id === draft.id)!));
                  return exportText(report);
                }) });
                setBusy(false);
              }}>{t('Send to COROS library')}</button>
              <button type="button" className="btn primary" disabled={!dirty} onClick={keep}>{t('Save')}</button>
            </div>
          </>
        )}
      </section>
      {confirmDialog}
    </div>
  );
}

/**
 * The runs done as a workout compared rep by rep (a workout is a kind of segment, the runner noted, and took all four steps proposed):
 * its steps a layout of laps, the segment of its reps in every run lapped so, opened in Compare.
 */
function CompareDone({ workout }: { workout: Workout }) {
  const layout = workoutLayout(workout);
  if (!comparable(layout)) return <button type="button" className="btn" disabled title={t('The Comparisons screen finds runs by their laps: give the workout a rep of a time or a distance and another step')}>{t('Compare the runs done')}</button>;
  const code = encodeRule(ruleOf({ type: 'pattern', laps: layout, tolerance: WORKOUT_TOLERANCE, workout: workout.name || t('Workout') }));
  return <Link className="btn" href={`/compare?items=q:${code}:0`} title={t('The runs lapped as its steps, rep by rep, in Comparisons')}>{t('Compare the runs done')}</Link>;
}
