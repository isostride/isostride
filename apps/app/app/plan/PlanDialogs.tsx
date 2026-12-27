'use client';

import { useEffect, useRef, useState } from 'react';
import { EditDialog, useFocusTrap } from '@/components';
import { PLAN_PROBLEM_WORDS, PLAN_START_WITHIN, PLAN_WEEKS, planProblems } from '@isostride/core/coros';
import { t } from '@isostride/core/i18n';
import { MAX_WEEKS, PHASES, dayAfter, mondayOfDay, startForEnd, type Applied, type Phase, type TrainingPlan } from '@isostride/core/plan';
import { PHASE_WORDS, dayText } from '@isostride/core/planner';

export const dayLong = (day: string) => dayText(day, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

/**
 * How many weeks a plan has, as typed: at once while no workout goes with it; a number that takes workouts away waits
 * until the field is left or Enter is pressed, and asks (the 1 of a 12 took all but a week's).
 */
function WeeksField({ weeks, losing, ask, onSet }: { weeks: number; losing: (weeks: number) => number; ask: (weeks: number) => Promise<boolean>; onSet: (weeks: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const asking = useRef(false);
  const read = (text: string) => { const n = Math.round(Number(text)); return n >= 1 ? Math.min(MAX_WEEKS, n) : null; };
  const done = async () => {
    if (typed === null || asking.current) return;
    const n = read(typed);
    asking.current = true;
    if (n !== null && n !== weeks && (!losing(n) || await ask(n))) onSet(n);
    asking.current = false;
    setTyped(null);
  };
  return <input type="number" min={1} max={MAX_WEEKS} style={{ width: 72 }} value={typed ?? weeks} onBlur={() => void done()} onKeyDown={(e) => { if (e.key !== 'Enter') return; e.preventDefault(); /* or it presses the button of the question that gets the focus */ void done(); }}
    onChange={(e) => { setTyped(e.target.value); const n = read(e.target.value); if (n !== null && !losing(n)) onSet(n); }} />;
}

/**
 * What a plan is beside its weeks: its name, how many weeks, its overview and phases, its sending to COROS and its
 * deleting, in a dialog over the grid so that the grid has the screen. Saved by itself as it is changed, as the grid
 * is; Esc, Close or a click beside it closes it.
 */
export function PlanDetails({ plan, onChange, losing, askShorten, today, busy, demo, onSend, onDelete, onClose }: {
  plan: TrainingPlan;
  onChange: (change: (plan: TrainingPlan) => TrainingPlan) => void;
  /** the workouts past the last of so many weeks */
  losing: (weeks: number) => number;
  askShorten: (weeks: number) => Promise<boolean>;
  today: string;
  busy: boolean;
  /** the demo: COROS is off */
  demo: boolean;
  onSend: (start: string) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box);
  const [start, setStart] = useState(today);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('input')?.focus();
    // A question over it catches its own Esc.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[role="alertdialog"]')) close.current(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const phaseWeeks = plan.phases.reduce((a, p) => a + p.weeks, 0);
  const setPhases = (change: (phases: TrainingPlan['phases']) => TrainingPlan['phases']) => onChange((p) => ({ ...p, phases: change(p.phases) }));
  const problems = planProblems(plan, start, today);
  return (
    <div className="confirm-backdrop" onClick={onClose}>
      <div ref={box} className="measure-dialog plan-dialog plan-details" role="dialog" aria-modal="true" aria-labelledby="plan-details-title" onClick={(e) => e.stopPropagation()}>
        <div className="measure-head">
          <h2 id="plan-details-title">{t('Details of the plan')}</h2>
          <span className="spacer" />
          <button type="button" className="btn sm" onClick={onClose}>{t('Close')}</button>
        </div>
        <div className="workout-head">
          <label className="field-col grow"><span className="muted small">{t('Name')}</span><input type="text" maxLength={90} value={plan.name} onChange={(e) => { const name = e.target.value; onChange((p) => ({ ...p, name })); }} /></label>
          <label className="field-col"><span className="muted small">{t('Weeks')}</span>
            <WeeksField weeks={plan.weeks} losing={losing} ask={askShorten} onSet={(weeks) => onChange((p) => (p.id === plan.id ? { ...p, weeks, days: p.days.filter((x) => x.day < weeks * 7) } : p))} />
          </label>
        </div>
        <label className="field-col"><span className="muted small">{t('Overview')}</span><textarea rows={3} value={plan.overview} onChange={(e) => { const overview = e.target.value; onChange((p) => ({ ...p, overview })); }} /></label>
        <div className="plan-phases" role="group" aria-label={t('Phases')}>
          <span className="muted small">{t('Phases')}</span>
          {plan.phases.map((p, i) => (
            <span key={i} className="plan-phase">
              <select aria-label={t('Phase {n}', { n: i + 1 })} value={p.phase} onChange={(e) => { const phase = e.target.value as Phase; setPhases((ps) => ps.map((x, j) => (j === i ? { ...x, phase } : x))); }}>
                {PHASES.map((ph) => <option key={ph} value={ph}>{t(PHASE_WORDS[ph])}</option>)}
              </select>
              <input type="number" min={1} max={MAX_WEEKS} aria-label={t('Weeks of phase {n}', { n: i + 1 })} style={{ width: 56 }} value={p.weeks} onChange={(e) => { const weeks = Math.max(1, Math.round(Number(e.target.value) || 1)); setPhases((ps) => ps.map((x, j) => (j === i ? { ...x, weeks } : x))); }} />
              <button type="button" className="btn icon sm" aria-label={t('Remove phase {n}', { n: i + 1 })} onClick={() => setPhases((ps) => ps.filter((_, j) => j !== i))}>✕</button>
            </span>
          ))}
          <button type="button" className="btn sm" onClick={() => setPhases((ps) => [...ps, { phase: 'build', weeks: Math.max(1, plan.weeks - phaseWeeks) }])}>{t('+ Phase')}</button>
          {phaseWeeks !== plan.weeks && <span className="warn-text small">{t('The phases make {n} weeks of the plan’s {weeks}.', { n: phaseWeeks, weeks: plan.weeks })}</span>}
        </div>
        <div className="plan-action">
          <b>{t('Send to COROS')}</b>
          <p className="muted small">{t('COROS takes a plan of {lo} to {hi} weeks starting within {n} days; the plan then runs on its calendar and the watch.', { lo: PLAN_WEEKS[0], hi: PLAN_WEEKS[1], n: PLAN_START_WITHIN })}</p>
          <div className="plan-action-row">
            <label className="small">{t('Start')} <input type="date" value={start} min={today} max={dayAfter(today, PLAN_START_WITHIN)} onChange={(e) => e.target.value && setStart(e.target.value)} /></label>
            <button type="button" className="btn" disabled={busy || demo || problems.length > 0} title={demo ? t('Off in the demo') : undefined} onClick={() => onSend(start)}>{t('Send the plan')}</button>
          </div>
          {problems.map((p) => <p key={p} className="warn-text small">{t(PLAN_PROBLEM_WORDS[p])}</p>)}
        </div>
        {onDelete && <div className="plan-foot"><button type="button" className="btn danger" onClick={onDelete}>{t('Delete')}</button></div>}
      </div>
    </div>
  );
}

/**
 * A plan put on the Log's calendar, from a Monday or to end in the week of a race, in the app's one editor; where it
 * is on it already, each with a way off.
 */
export function ApplyDialog({ plan, applications, first, onApply, onTakeOff, onCancel }: {
  plan: TrainingPlan;
  applications: Applied[];
  /** the Monday offered */
  first: string;
  onApply: (start: string, race: string | undefined) => void;
  onTakeOff: (a: Applied) => void;
  onCancel: () => void;
}) {
  const [start, setStart] = useState(first);
  const [race, setRace] = useState('');
  return (
    <EditDialog kind="plan" kindLabel={t('Apply to the calendar')} title={plan.name || t('Plan')} saveLabel={t('Apply from {day}', { day: dayLong(start) })} canSave={plan.days.length > 0} onCancel={onCancel}
      // The race day kept with it when the plan was set to end in its week: the forecast's day.
      onSave={() => onApply(start, race && startForEnd(race, plan.weeks) === start ? race : undefined)}>
      <p className="muted small plan-apply-note">{t('Its workouts are put on the Log’s calendar, week 1 from the Monday given; each day a copy of its own.')}</p>
      <div className="plan-action-row">
        <label className="small">{t('From')} <input type="date" value={start} onChange={(e) => { if (e.target.value) { setStart(mondayOfDay(e.target.value)); setRace(''); } }} /></label>
        <span className="muted small">{t('or to end in the week of')}</span>
        <label className="small"><input type="date" aria-label={t('Race day')} value={race} onChange={(e) => { setRace(e.target.value); if (e.target.value) setStart(startForEnd(e.target.value, plan.weeks)); }} /></label>
      </div>
      {applications.length > 0 && (
        <ul className="plan-applied">
          {applications.map((a) => (
            <li key={a.id} className="plan-applied-head">
              <span className="small">{t('Applied from {day}', { day: dayLong(a.start) })}{a.race ? ` · ${t('race on {day}', { day: dayLong(a.race) })}` : ''}</span>
              <button type="button" className="btn sm" onClick={() => onTakeOff(a)}>{t('Take off from today')}</button>
            </li>
          ))}
        </ul>
      )}
    </EditDialog>
  );
}
