'use client';

import { useEffect, useRef, useState } from 'react';
import { EditDialog, useFocusTrap } from '@/components';
import { t, tn } from '@isostride/core/i18n';
import { estimate, type Anchors, type TrainingPlan, type Workout } from '@isostride/core/plan';
import { PHASE_WORDS, SPORT_WORDS, estimateText, loadUnit, stepsLine } from '@isostride/core/planner';
import { phaseOfWeek } from './PlanGrid';

/**
 * A day of a plan filled from the library: one press puts a workout on it, Enter in the search the first found (the
 * runner found building a plan slow: each workout went through the whole editor). A new one is built in the editor.
 */
export function QuickAdd({ title, library, anchors, onPick, onNew, onClose }: {
  title: string; library: Workout[]; anchors: Anchors; onPick: (w: Workout) => void; onNew: () => void; onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box);
  const [q, setQ] = useState('');
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('input')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close.current(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const words = q.trim().toLowerCase();
  const shown = library.filter((w) => `${w.name} ${w.description}`.toLowerCase().includes(words));
  const unit = loadUnit(anchors);
  return (
    <div className="confirm-backdrop" onClick={onClose}>
      <div ref={box} className="measure-dialog quick-add" role="dialog" aria-modal="true" aria-labelledby="quick-add-title" onClick={(e) => e.stopPropagation()}>
        <div className="measure-head">
          <h2 id="quick-add-title">{title}</h2>
          <span className="spacer" />
          <button type="button" className="btn sm" onClick={onClose}>{t('Close')}</button>
        </div>
        <div className="plan-library-head">
          <input type="search" aria-label={t('Search the library')} placeholder={t('Search the library…')} value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && shown[0]) { e.preventDefault(); onPick(shown[0]); } }} />
          <button type="button" className="btn" onClick={onNew}>{t('New workout')}</button>
        </div>
        {!shown.length && <p className="muted small" role="status">{t('No workout of the library has these words.')}</p>}
        <ul className="plan-items">
          {shown.map((w) => (
            <li key={w.id}>
              <button type="button" className="plan-item" onClick={() => onPick(w)}>
                <span className="plan-item-head"><b>{w.name || t('Workout')}</b><span className="muted small tnum">{estimateText(estimate(w, anchors), unit)}</span></span>
                <span className="muted small plan-item-steps">{w.sections.length ? stepsLine(w) : t(SPORT_WORDS[w.sport])}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** A week of a plan copied to any others at once, the next one picked to begin with; what those hold and lose is said first. */
export function CopyWeek({ plan, week, onCopy, onCancel }: { plan: TrainingPlan; week: number; onCopy: (to: number[]) => void; onCancel: () => void }) {
  const others = Array.from({ length: plan.weeks }, (_, w) => w).filter((w) => w !== week);
  const [to, setTo] = useState<number[]>([others.find((w) => w > week) ?? others[0]]);
  const count = (w: number) => plan.days.filter((d) => Math.floor(d.day / 7) === w).reduce((a, d) => a + d.workouts.length, 0);
  const lost = to.reduce((a, w) => a + count(w), 0);
  const after = others.filter((w) => w > week);
  return (
    <EditDialog kind="plan" kindLabel={t('Copy a week')} title={t('Week {w}', { w: week + 1 })} saveLabel={tn(to.length, 'Copy to {n} week', 'Copy to {n} weeks')} canSave={to.length > 0} onCancel={onCancel} onSave={() => onCopy(to)}>
      <div className="copy-weeks" role="group" aria-label={t('The weeks to copy it to')}>
        {others.map((w) => {
          const phase = phaseOfWeek(plan, w);
          return (
            <label key={w} className="copy-week">
              <input type="checkbox" checked={to.includes(w)} onChange={(e) => { const on = e.target.checked; setTo((x) => (on ? [...x, w] : x.filter((y) => y !== w))); }} />
              <b>{t('W{week}', { week: w + 1 })}</b>
              <span className="muted small">{[...(phase ? [t(PHASE_WORDS[phase])] : []), count(w) ? tn(count(w), '{n} workout', '{n} workouts') : t('empty')].join(' · ')}</span>
            </label>
          );
        })}
      </div>
      <div className="plan-action-row">
        {after.length > 1 && <button type="button" className="btn sm" onClick={() => setTo(after)}>{t('All the weeks after it')}</button>}
        <button type="button" className="btn sm" disabled={!to.length} onClick={() => setTo([])}>{t('Clear')}</button>
        {lost > 0 && <span className="warn-text small" role="status">{tn(lost, '{n} workout there is replaced.', '{n} workouts there are replaced.')}</span>}
      </div>
    </EditDialog>
  );
}
