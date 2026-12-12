'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { distanceUnit, paceUnit, t } from '@/lib/i18n';
import { duration, km, pace } from '@/lib/format';
import type { IndexedRun } from '@/lib/kernel';
import { complianceOf, dayAfter, estimate, matchRuns, plannedOn, todayDay, type DoneRun } from '@/lib/plan';
import { usePlanner } from '../plan/usePlanner';
import { COMPLIANCE_WORDS, SPORT_WORDS, dayText, estimateText, stepsLine } from '../plan/words';

/** The days a Today tile shows, as its setting keeps them: today alone, or today and tomorrow. */
export type TodayDays = 'today' | 'tomorrow';

const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/**
 * Today (the runner wanted a widget of the day: its training and its plan): the workouts planned for today,
 * each with what it comes to, its steps and how it went against the run done with it, and today's runs no
 * plan asked for; set in the tile itself to show tomorrow's plan beside it (`days`).
 */
export function TodayTile({ runs, days, onDays }: { runs: IndexedRun[]; days: TodayDays; onDays: (d: TodayDays) => void }) {
  const planner = usePlanner();
  const today = todayDay();
  const shown = days === 'tomorrow' ? [today, dayAfter(today, 1)] : [today];
  const done = useMemo<DoneRun[]>(() => runs.filter((r) => localDay(r.startTime) === today).map((r) => ({ id: r.id, day: today, distance: r.distance, duration: r.duration, laps: r.laps })), [runs, today]);
  const unit = planner.loadUnit;

  return (
    <div className="dash-today">
      <div className="segmented dash-today-days" role="radiogroup" aria-label={t('Days shown')}>
        <button type="button" role="radio" aria-checked={days === 'today'} className={days === 'today' ? 'on' : ''} onClick={() => onDays('today')}>{t('Today')}</button>
        <button type="button" role="radio" aria-checked={days === 'tomorrow'} className={days === 'tomorrow' ? 'on' : ''} onClick={() => onDays('tomorrow')}>{t('Today and tomorrow')}</button>
      </div>
      {!planner.file || !planner.anchors ? <p className="muted small" role="status">{t('Reading your data…')}</p> : (
        <div className={`dash-today-grid days-${shown.length}`}>
          {shown.map((day) => {
            const planned = plannedOn(planner.file!, day);
            const isToday = day === today;
            const matched = isToday ? matchRuns(planned, done, planner.anchors!) : new Map<string, DoneRun | null>();
            const used = new Set([...matched.values()].filter(Boolean).map((r) => r!.id));
            const free = isToday ? runs.filter((r) => localDay(r.startTime) === today && !used.has(r.id)) : [];
            return (
              <section key={day} className="dash-today-day" aria-label={isToday ? t('Today') : t('Tomorrow')}>
                <h3>{isToday ? t('Today') : t('Tomorrow')} <span className="muted">· {dayText(day, { weekday: 'long', day: 'numeric', month: 'short' })}</span></h3>
                {!planned.length && !free.length && <p className="muted small">{isToday ? t('Nothing planned and no run yet.') : t('Nothing planned.')}</p>}
                <ul className="dash-today-list">
                  {planned.map((p) => {
                    const e = estimate(p.workout, planner.anchors!);
                    const run = matched.get(p.id) ?? null;
                    const c = complianceOf(p, e, run, today);
                    return (
                      <li key={p.id} className={`dash-today-item c-${c.status}`}>
                        <div className="dash-today-head">
                          <b>{p.workout.name || t('Workout')}</b>
                          <span className="chip small">{t(SPORT_WORDS[p.workout.sport])}</span>
                          <span className="spacer" />
                          <span className={`compliance c-${c.status}`}>{t(COMPLIANCE_WORDS[c.status])}{c.ratio !== null ? ` · ${Math.round(c.ratio * 100)} %` : ''}</span>
                        </div>
                        <p className="small tnum">{t('Planned')}: {estimateText(e, unit)}</p>
                        {p.workout.sections.length > 0 && <p className="muted small">{stepsLine(p.workout)}</p>}
                        {run && <RunLine run={runs.find((r) => r.id === run.id)!} />}
                      </li>
                    );
                  })}
                  {free.map((r) => (
                    <li key={r.id} className="dash-today-item c-free">
                      <div className="dash-today-head"><b>{r.title ?? r.workoutType ?? t('Run')}</b><span className="spacer" /><span className="compliance">{t('Not planned')}</span></div>
                      <RunLine run={r} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <Link className="row-open" href="/plan">{t('Plan →')}</Link>
    </div>
  );
}

/** A run done: its distance, time and pace, the way to it. */
function RunLine({ run }: { run: IndexedRun }) {
  return (
    <Link className="dash-today-run small tnum" href={`/run?id=${run.id}`}>
      {t('Run')}: {km(run.distance)} {distanceUnit()} · {duration(run.duration)} · {pace(run.avgSpeed)} {paceUnit()} →
    </Link>
  );
}
