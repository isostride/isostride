'use client';

import { useState } from 'react';
import { notify, useConfirm, useToday } from '@/components';
import { corosPlanText, exportText, sendPlan } from '@isostride/core/coros';
import { distanceUnit, number, t, tn, toDistance } from '@isostride/core/i18n';
import {
  appliedProgress, appliedWithin, applyPlan, blankWorkout, copyPlanWeek, copyWorkout, dayAfter, endOfApplied, mondayOfDay, nearestApplied, newId, planChanges, planFromCalendar, removePlan, savePlan, unapplyPlan, updateApplied, withPlanDay,
  type Anchors, type DoneRun, type PlanFile, type TrainingPlan, type WeekProgress, type Workout,
} from '@isostride/core/plan';
import { DAY_SHORT, PHASE_WORDS, dayText } from '@isostride/core/planner';
import { withCoros } from './corosLink';
import { PlanDay } from './PlanDay';
import { ApplyDialog, PlanDetails, dayLong } from './PlanDialogs';
import { DAYS, PlanGrid } from './PlanGrid';
import { CopyWeek, QuickAdd } from './QuickDialogs';
import { useAutosave, useDraft } from './usePlanner';
import { WorkoutDialog } from './WorkoutDialog';

/** A new plan: 8 weeks, a base of 4 and a build of 4 (the model's choice). */
const blankPlan = (): TrainingPlan => ({ id: newId('plan'), name: '', overview: '', weeks: 8, phases: [{ phase: 'base', weeks: 4 }, { phase: 'build', weeks: 4 }], days: [] });
const short = (day: string) => dayText(day, DAY_SHORT);
/** How many of the days that differ are named. */
const DAYS_NAMED = 4;

/**
 * The plans of weeks (COROS's Training Hub's plans: the runner wanted all the Hub has), one at a time over the whole
 * width (the runner found the screen inefficient: its grid came last and did not fit): picked in the head, the one
 * running today first; its weeks with what was done of them; its details, its applying and its days in dialogs. A plan
 * changed while it is on the calendar is put there from today on by one button, or takes the calendar's days instead.
 */
export function PlansTab({ file, anchors, runs, save, demo }: { file: PlanFile; anchors: Anchors; /** the runs done, set against the plans applied */ runs: DoneRun[]; save: (next: PlanFile, from: PlanFile) => Promise<void>; demo: boolean }) {
  const today = useToday();
  const { open, draft, setDraft, stored, choose, dirty } = useDraft(file.plans, undefined, nearestApplied(file, today)?.plan);
  // A plan is saved by itself as it is changed (its grid is changed in dialogs; nothing is lost going to another).
  const { take } = useAutosave(draft, dirty, (d) => { void save(savePlan(file, d), file); });
  /** another plan opened, the change still waiting saved first */
  const pick = (p: TrainingPlan | null) => { const d = take(); if (d) void save(savePlan(file, d), file); setAppliedId(null); void choose(p, true); };
  const [cell, setCell] = useState<{ day: number; index: number | null } | null>(null);
  /** the day a workout of the library is picked for; a new one, or an empty library, goes to the editor */
  const [adding, setAdding] = useState<number | null>(null);
  const [copying, setCopying] = useState<number | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'details' | 'apply' | null>(null);
  /** the application picked, of a plan applied more than once */
  const [appliedId, setAppliedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDialog, confirm] = useConfirm();
  /** the file with the plan as shown, its change still waiting taken in: what is applied or sent is what is shown */
  const withDraft = (): PlanFile => { take(); return savePlan(file, draft!); };
  const change = (make: (plan: TrainingPlan) => TrainingPlan) => setDraft((d) => (d ? make(d) : d));
  const of = (n: number): Workout[] => draft?.days.find((d) => d.day === n)?.workouts ?? [];
  const setDays = (n: number, workouts: Workout[]) => change((d) => withPlanDay(d, n, workouts));
  /** the plan changed with a notice that takes it back, while the same plan is open */
  const changeSaid = (make: (plan: TrainingPlan) => TrainingPlan, text: string) => {
    const before = draft;
    if (!before) return;
    change(make);
    notify({ text, undo: () => change((d) => (d.id === before.id ? before : d)) });
  };
  const dayName = (n: number) => ({ w: Math.floor(n / 7) + 1, day: t(DAYS[n % 7]) });
  const losing = (weeks: number) => (draft?.days ?? []).filter((d) => d.day >= weeks * 7).reduce((a, d) => a + d.workouts.length, 0);
  const applications = file.applied.filter((a) => a.plan === open);
  const applied = applications.find((a) => a.id === appliedId) ?? (open ? nearestApplied(file, today, open) : null);
  const differ = draft && applied ? planChanges(file, draft, applied, today) : [];
  const span = (id: string) => { const a = nearestApplied(file, today, id); return a ? ` · ${short(a.start)} – ${short(endOfApplied(file, a))}` : ''; };

  const apply = async (start: string, race: string | undefined) => {
    if (!draft) return;
    const shown = withDraft();
    let base = shown;
    // A plan already on these weeks: replaced from the start, not doubled.
    const there = appliedWithin(base, start, draft.weeks);
    if (there.length) {
      const names = there.map((a) => file.plans.find((p) => p.id === a.plan)?.name || t('Plan')).join(', ');
      if (!(await confirm({ title: t('Replace {names} on the calendar?', { names }), message: t('These weeks have {names} applied: its workouts from {day} on are removed, and this plan put in their place.', { names, day: dayLong(start) }), confirm: t('Replace'), danger: true }))) { void save(shown, file); return; }
      for (const a of there) base = unapplyPlan(base, a.id, start);
    }
    const { file: next, applied: made } = applyPlan(base, draft.id, start, race);
    await save(next, file);
    setAppliedId(made?.id ?? null);
    setDialog(null);
    notify({ text: t('{name} applied from {day}: see the Log.', { name: draft.name || t('Plan'), day: dayLong(start) }) });
  };
  const update = async () => {
    if (!applied) return;
    const base = withDraft();
    const next = updateApplied(base, applied.id, today);
    // COROS's tools cannot take a workout off its calendar: said when one went.
    const left = base.schedule.some((p) => p.workout.coros?.idInPlan && !next.schedule.some((x) => x.id === p.id));
    await save(next, file);
    notify({ text: `${t('The calendar follows the plan from today.')}${left ? ` ${t('What was removed is still on COROS: remove it in the COROS app.')}` : ''}`, undo: () => { void save(base, next); } });
  };
  const send = async (start: string) => {
    if (!draft) return;
    setBusy(true);
    notify({ text: await withCoros(async (call) => {
      const { file: next, report } = await sendPlan(withDraft(), draft.id, start, call, today);
      await save(next, file);
      return exportText(report);
    }) });
    setBusy(false);
  };
  const remove = async () => {
    if (!stored || !(await confirm({ title: t('Delete {name}?', { name: stored.name || t('Plan') }), message: t('The plan is deleted; the days it was applied to keep their workouts.'), confirm: t('Delete'), danger: true }))) return;
    take();
    setDialog(null);
    await save(removePlan(file, stored.id), file);
    void choose(file.plans.find((p) => p.id !== stored.id) ?? null, true);
  };

  return (
    <>
      <section className="card plan-editor plan-screen" aria-label={t('Plan')}>
        <div className="plan-bar">
          {(draft || file.plans.length > 0) && (
            <select className="select plan-pick" aria-label={t('The plan shown')} value={draft?.id ?? ''} onChange={(e) => pick(file.plans.find((p) => p.id === e.target.value) ?? null)}>
              {!draft && <option value="">{t('Pick a plan')}</option>}
              {(stored || !draft ? file.plans : [...file.plans, draft]).map((p) => <option key={p.id} value={p.id}>{(p.id === draft?.id ? draft.name : p.name) || t('Plan')}{span(p.id)}</option>)}
            </select>
          )}
          {draft && <button type="button" className="btn" onClick={() => setDialog('details')}>{t('Details…')}</button>}
          <button type="button" className={`btn${draft ? '' : ' primary'}`} onClick={() => { pick(blankPlan()); setDialog('details'); }}>{t('New plan')}</button>
          <span className="spacer" />
          {draft && <span className="muted small" role="status">{dirty ? t('Saving…') : t('Saved')}</span>}
          {draft && <button type="button" className={`btn${applied ? '' : ' primary'}`} disabled={!draft.days.length && !applications.length} onClick={() => setDialog('apply')}>{t('Apply to the calendar…')}</button>}
        </div>
        {!draft ? <p className="muted plan-empty">{file.plans.length ? t('Pick a plan, or make a new one.') : t('No plans yet: make one, or import yours from COROS in Settings, Data.')}</p> : (
          <>
            <div className="plan-facts muted small">
              <span>{tn(draft.weeks, '{n} week', '{n} weeks')} · {tn(draft.days.reduce((a, d) => a + d.workouts.length, 0), '{n} workout', '{n} workouts')}{draft.phases.length ? ` · ${draft.phases.map((x) => t(PHASE_WORDS[x.phase])).join(' → ')}` : ''}{corosPlanText(draft.coros?.status) ? ` · ${corosPlanText(draft.coros?.status)}` : ''}</span>
              {applied && (applications.length > 1 ? (
                <select className="select small" aria-label={t('Where it is applied')} value={applied.id} onChange={(e) => setAppliedId(e.target.value)}>
                  {applications.map((a) => <option key={a.id} value={a.id}>{t('Applied from {day}', { day: dayLong(a.start) })}</option>)}
                </select>
              ) : <span>{t('Applied from {day}', { day: dayLong(applied.start) })}{applied.race ? ` · ${t('race on {day}', { day: dayLong(applied.race) })}` : ''}</span>)}
              {applied && <Progress weeks={appliedProgress(file, applied.id, runs, anchors, today)} />}
            </div>
            {applied && differ.length > 0 && (
              <div className="plan-differs small" role="group" aria-label={t('The plan and the calendar differ')}>
                <span>{tn(differ.length, 'The plan and the calendar differ on {n} day from today: {days}.', 'The plan and the calendar differ on {n} days from today: {days}.', { days: `${differ.slice(0, DAYS_NAMED).map(short).join(', ')}${differ.length > DAYS_NAMED ? '…' : ''}` })}</span>
                <span className="spacer" />
                <button type="button" className="btn sm primary" onClick={() => void update()}>{t('Update the calendar from today')}</button>
                <button type="button" className="btn sm" onClick={() => changeSaid((d) => planFromCalendar(file, d, applied, today), t('The plan follows the calendar from today.'))}>{t('Take the calendar’s days')}</button>
              </div>
            )}
            <PlanGrid key={draft.id} plan={draft} onChange={change} file={file} applied={applied} anchors={anchors} runs={runs} today={today} onCell={(c) => { if (c.index === null && file.library.length) setAdding(c.day); else setCell(c); }} onCopyWeek={setCopying} onDay={setDay} />
          </>
        )}
      </section>
      {dialog === 'details' && draft && (
        <PlanDetails key={draft.id} plan={draft} onChange={change} losing={losing} today={today} busy={busy} demo={demo} onSend={(start) => void send(start)} onDelete={stored ? () => void remove() : undefined} onClose={() => setDialog(null)}
          askShorten={(weeks) => confirm({ title: t('Shorten the plan?'), message: tn(losing(weeks), 'The weeks taken off hold {n} workout: it goes with them.', 'The weeks taken off hold {n} workouts: they go with them.'), confirm: t('Shorten'), danger: true })} />
      )}
      {dialog === 'apply' && draft && (
        <ApplyDialog plan={draft} applications={applications} first={mondayOfDay(dayAfter(today, 7))} onCancel={() => setDialog(null)} onApply={(start, race) => void apply(start, race)}
          onTakeOff={async (a) => {
            if (!(await confirm({ title: t('Take the plan off the calendar?'), message: t('Its workouts from today on are removed; the days gone by stay.'), confirm: t('Take off'), danger: true }))) return;
            await save(unapplyPlan(file, a.id, today), file);
          }} />
      )}
      {day && <PlanDay key={day} day={day} file={file} anchors={anchors} runs={runs.filter((r) => r.day === day)} onSave={save} onClose={() => setDay(null)} demo={demo} />}
      {adding !== null && draft && (
        <QuickAdd title={t('Add to week {w}, {day}', dayName(adding))} library={file.library} anchors={anchors} onClose={() => setAdding(null)}
          onNew={() => { setCell({ day: adding, index: null }); setAdding(null); }}
          onPick={(w) => {
            changeSaid((d) => withPlanDay(d, adding, [...(d.days.find((x) => x.day === adding)?.workouts ?? []), copyWorkout(w)]), t('{name} added to {day}.', { name: w.name || t('Workout'), day: t('week {w}, {day}', dayName(adding)) }));
            setAdding(null);
          }} />
      )}
      {copying !== null && draft && (
        <CopyWeek plan={draft} week={copying} onCancel={() => setCopying(null)} onCopy={(to) => {
          changeSaid((d) => copyPlanWeek(d, copying, to), tn(to.length, 'Week {w} copied to {n} week.', 'Week {w} copied to {n} weeks.', { w: copying + 1 }));
          setCopying(null);
        }} />
      )}
      {cell && draft && (
        <WorkoutDialog
          title={t('Week {w}, {day}', dayName(cell.day))}
          anchors={anchors}
          initial={cell.index === null ? blankWorkout() : structuredClone(of(cell.day)[cell.index])}
          onCancel={() => setCell(null)}
          onDelete={cell.index === null ? undefined : async () => {
            if (!(await confirm({ title: t('Remove {name}?', { name: of(cell.day)[cell.index!].name || t('this workout') }), message: t('It leaves the plan’s day.'), confirm: t('Remove'), danger: true }))) return;
            setDays(cell.day, of(cell.day).filter((_, i) => i !== cell.index));
            setCell(null);
          }}
          onSave={(w) => { const list = of(cell.day); setDays(cell.day, cell.index === null ? [...list, w] : list.map((x, i) => (i === cell.index ? w : x))); setCell(null); }}
        />
      )}
      {confirmDialog}
    </>
  );
}

/** How a plan applied went so far, in one line; week by week and day by day the grid shows it. */
function Progress({ weeks }: { weeks: WeekProgress[] }) {
  const sum = (k: 'due' | 'done' | 'under' | 'over' | 'missed' | 'planned' | 'run') => weeks.reduce((a, w) => a + w[k], 0);
  const km = (m: number) => number(toDistance(m), 1);
  if (!sum('due')) return <span>{t('Nothing of it due yet.')}</span>;
  return <span>{t('So far {done} of {due} as planned, {under} short, {over} beyond, {missed} missed · {run} of {planned} {unit} run.', { done: sum('done'), due: sum('due'), under: sum('under'), over: sum('over'), missed: sum('missed'), run: km(sum('run')), planned: km(sum('planned')), unit: distanceUnit() })}</span>;
}
