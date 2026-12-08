'use client';

import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { eager, notify, useConfirm } from '@/components';
import { useLocale } from '@/lib/client';
import { sendWorkout } from '@/lib/coros';
import { msg, t } from '@/lib/i18n';
import { addPlanned, blankWorkout, copyWorkout, dayAfter, estimate, removeWorkout, saveWorkout, todayDay, type Anchors, type DoneRun, type PlanFile } from '@/lib/plan';
import { localDay } from '@/lib/log';
import { starterWorkouts } from './starters';
import { COROS_STATE_WORDS, corosState, exportText, withCoros } from './corosLink';
import { useDraft, usePlanner } from './usePlanner';
import { SPORT_WORDS, dayText, estimateText, loadUnit, stepsLine } from './words';
import { WorkoutEditor } from './WorkoutEditor';

// The plans and COROS tabs, loaded when opened: the screen stays within its budget of scripts.
const PlansTab = dynamic(() => import('./PlansTab').then((m) => m.PlansTab), { ssr: false });
const CorosTab = dynamic(() => import('./CorosTab').then((m) => m.CorosTab), { ssr: false });
// The load and form ahead, loaded at once beside the screen: Banister's model (lib/load) stays out of its first scripts.
const LoadAhead = eager(() => import('./LoadAhead').then((m) => m.LoadAhead));

const TABS = [['workouts', msg('Workouts')], ['plans', msg('Plans')], ['coros', msg('COROS')]] as const;
type Tab = (typeof TABS)[number][0];

export default function PlanPageWrapper() {
  useLocale();
  return <Suspense fallback={<div className="page wide-page"><div className="page-head"><h1>{t('Plan')}</h1></div></div>}><PlanPage /></Suspense>;
}

/**
 * The Plan screen (need "Training planner": "biblioteka treningów i plany wielotygodniowe na osobnym ekranie Plan"):
 * the load of the weeks gone by against the weeks planned, then one tab at a time: the library of workouts with
 * their builder, the plans of weeks, and COROS (import and export through its MCP server).
 */
function PlanPage() {
  const params = useSearchParams();
  const router = useRouter();
  const asked = params.get('tab');
  const tab: Tab = TABS.some(([k]) => k === asked) ? (asked as Tab) : 'workouts';
  const planner = usePlanner();
  const runs = useMemo<DoneRun[]>(() => (planner.index?.runs ?? []).map((r) => ({ id: r.id, day: localDay(r.startTime), distance: r.distance, duration: r.duration })), [planner.index]);
  const setTab = (next: Tab) => router.replace(next === 'workouts' ? '/plan' : `/plan?tab=${next}`);
  return (
    <div className="page wide-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Workouts, plans and the calendar, with COROS both ways')}</div>
          <h1>{t('Plan')}</h1>
        </div>
      </div>
      {planner.file && planner.anchors && <LoadAhead file={planner.file} anchors={planner.anchors} index={planner.index} form={planner.form} />}
      <div className="tabs page-tabs" role="tablist" aria-label={t('Plan sections')}>
        {TABS.map(([k, name]) => <button key={k} type="button" role="tab" id={`tab-${k}`} aria-selected={tab === k} aria-controls={tab === k ? `panel-${k}` : undefined} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t(name)}</button>)}
      </div>
      {/* The library stays open behind the other tabs: a workout being built is not lost going to them. */}
      <div role="tabpanel" id="panel-workouts" aria-labelledby="tab-workouts" hidden={tab !== 'workouts'}>
        {planner.file && planner.anchors && <WorkoutsTab file={planner.file} anchors={planner.anchors} save={planner.save} demo={planner.demo} />}
      </div>
      {tab !== 'workouts' && (
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {planner.file && planner.anchors && (tab === 'plans'
            ? <PlansTab file={planner.file} anchors={planner.anchors} runs={runs} save={planner.save} demo={planner.demo} />
            : <CorosTab file={planner.file} save={planner.save} demo={planner.demo} />)}
        </div>
      )}
    </div>
  );
}

/** The library: its workouts at the left, the one open in the builder at the right, put on a day or sent to COROS from there. */
function WorkoutsTab({ file, anchors, save, demo }: { file: PlanFile; anchors: Anchors; save: (f: PlanFile) => Promise<void>; demo: boolean }) {
  const [confirmDialog, confirm] = useConfirm();
  const { open, draft, setDraft, stored, choose, dirty } = useDraft(file.library, (d) => confirm({ title: t('Discard the changes to {name}?', { name: d.name || t('Workout') }), message: t('They are not saved: Save keeps them.'), confirm: t('Discard'), danger: true }));
  const [day, setDay] = useState(dayAfter(todayDay(), 1));
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const unit = loadUnit(anchors);
  const keep = async () => {
    if (!draft) return;
    const w = { ...draft, name: draft.name.trim() || t('Workout') };
    setDraft(w);
    await save(saveWorkout(file, w));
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
          <div className="muted small empty">
            <p>{t('No workouts yet: build one, start from four common ones, or import yours from COROS (the COROS tab).')}</p>
            <button type="button" className="btn sm" onClick={async () => { const ws = starterWorkouts(); await save({ ...file, library: [...file.library, ...ws] }); void choose(ws[0], true); }}>{t('Add an easy run, a tempo run, intervals and a long run')}</button>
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
        {!draft ? <p className="muted empty">{t('Pick a workout of the library, or make a new one.')}</p> : (
          <>
            <WorkoutEditor value={draft} onChange={setDraft} anchors={anchors} />
            <div className="plan-foot">
              {stored && <button type="button" className="btn danger" onClick={async () => {
                if (!(await confirm({ title: t('Delete {name}?', { name: stored.name || t('Workout') }), message: t('It leaves the library; the days it was put on keep their own copies.'), confirm: t('Delete'), danger: true }))) return;
                await save(removeWorkout(file, stored.id));
                void choose(file.library.find((w) => w.id !== stored.id) ?? null, true);
              }}>{t('Delete')}</button>}
              {stored && <button type="button" className="btn" onClick={async () => { const c = { ...copyWorkout(draft), name: t('{name} (copy)', { name: draft.name }) }; await save(saveWorkout(file, c)); void choose(c, true); }}>{t('Duplicate')}</button>}
              <span className="spacer" />
              <label className="small">{t('On')} <input type="date" aria-label={t('The day to put it on')} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
              <button type="button" className="btn" onClick={async () => { await save(addPlanned(saveWorkout(file, draft), day, draft).file); notify({ text: t('{name} planned on {day}.', { name: draft.name || t('Workout'), day: dayText(day, { day: 'numeric', month: 'long' }) }) }); }}>{t('Put on the day')}</button>
              <button type="button" className="btn" disabled={busy || demo || !stored} title={demo ? t('Off in the demo') : !stored ? t('Save it first') : undefined} onClick={async () => {
                setBusy(true);
                notify({ text: await withCoros(async (call) => {
                  const { file: next, report } = await sendWorkout(saveWorkout(file, draft), draft.id, call);
                  await save(next);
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
