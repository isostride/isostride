'use client';

import { useRef, useState } from 'react';
import { notify, useConfirm } from '@/components';
import { PLAN_PROBLEM_WORDS, PLAN_START_WITHIN, PLAN_WEEKS, corosPlanText, exportText, planProblems, sendPlan } from '@isostride/core/coros';
import { distanceUnit, msg, number, t, tn, toDistance } from '@isostride/core/i18n';
import { duration } from '@isostride/core/format';
import {
  LOAD_JUMP_WEEKS, PHASES, appliedProgress, appliedWithin, applyPlan, blankWorkout, loadJump, movePlanWorkout, withPlanDay, copyWorkout, dayAfter, estimate, mondayOfDay, newId, removePlan, savePlan, startForEnd, todayDay, unapplyPlan,
  type Anchors, type DoneRun, type Phase, type PlanFile, type TrainingPlan, type WeekProgress, type Workout,
} from '@isostride/core/plan';
import { withCoros } from './corosLink';
import { useAutosave, useDraft } from './usePlanner';
import { PHASE_WORDS, dayText, estimateText, loadUnit } from '@isostride/core/planner';
import { WorkoutDialog } from './WorkoutDialog';

/** The type of a plan's workout dragged over its grid: moved, or copied with Alt (⌥) held, as in the Log's calendar. */
// i18n-ignore
const CELL_TYPE = 'application/x-isostride-plan-cell';
const DAYS = [msg('Mon'), msg('Tue'), msg('Wed'), msg('Thu'), msg('Fri'), msg('Sat'), msg('Sun')];
const dayLong = (day: string) => dayText(day, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
/** A new plan: 8 weeks, a base of 4 and a build of 4 (the model's choice). */
const blankPlan = (): TrainingPlan => ({ id: newId('plan'), name: '', overview: '', weeks: 8, phases: [{ phase: 'base', weeks: 4 }, { phase: 'build', weeks: 4 }], days: [] });

/** The phase a week of a plan is in, by its phases' weeks; null past them. */
function phaseOfWeek(plan: TrainingPlan, week: number): Phase | null {
  let at = 0;
  for (const p of plan.phases) { at += p.weeks; if (week < at) return p.phase; }
  return null;
}

/**
 * How many weeks a plan has, as typed: at once while no workout goes with it; a number that takes workouts away waits
 * until the field is left or Enter is pressed, and asks (the 1 of a 12 took all but a week's).
 */
function WeeksField({ weeks, losing, ask, onSet }: { weeks: number; losing: (weeks: number) => number; ask: (weeks: number) => Promise<boolean>; onSet: (weeks: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const asking = useRef(false);
  const read = (text: string) => { const n = Math.round(Number(text)); return n >= 1 ? Math.min(52, n) : null; };
  const done = async () => {
    if (typed === null || asking.current) return;
    const n = read(typed);
    asking.current = true;
    if (n !== null && n !== weeks && (!losing(n) || await ask(n))) onSet(n);
    asking.current = false;
    setTyped(null);
  };
  return <input type="number" min={1} max={52} style={{ width: 72 }} value={typed ?? weeks} onBlur={() => void done()} onKeyDown={(e) => { if (e.key !== 'Enter') return; e.preventDefault(); /* or it presses the button of the question that gets the focus */ void done(); }}
    onChange={(e) => { setTyped(e.target.value); const n = read(e.target.value); if (n !== null && !losing(n)) onSet(n); }} />;
}

/**
 * The plans of weeks (COROS's Training Hub's plans: the runner wanted all the Hub has): a plan's
 * name, overview, weeks and phases, its workouts day by day in a grid of weeks with each week's totals; a week
 * copied to the next; the plan applied to the Log's calendar from a Monday or to end in the week of a race, and
 * taken off again; sent to COROS as a plan of its own from a start day.
 */
export function PlansTab({ file, anchors, runs, save, demo }: { file: PlanFile; anchors: Anchors; /** the runs done, set against the plans applied */ runs: DoneRun[]; save: (next: PlanFile, from: PlanFile) => Promise<void>; demo: boolean }) {
  const { open, draft, setDraft, stored, choose, dirty } = useDraft(file.plans);
  // A plan is saved by itself as it is changed (its grid is changed in dialogs; nothing is lost going to another).
  const { take } = useAutosave(draft, dirty, (d) => { void save(savePlan(file, d), file); });
  /** another plan opened, the change still waiting saved first */
  const pick = (p: TrainingPlan | null) => { const d = take(); if (d) void save(savePlan(file, d), file); void choose(p, true); };
  const [cell, setCell] = useState<{ day: number; index: number | null } | null>(null);
  const [start, setStart] = useState(mondayOfDay(dayAfter(todayDay(), 7)));
  const [race, setRace] = useState('');
  const [corosStart, setCorosStart] = useState(todayDay());
  const [busy, setBusy] = useState(false);
  const [confirmDialog, confirm] = useConfirm();
  const unit = loadUnit(anchors);
  const today = todayDay();
  /** the file with the plan as shown, its change still waiting taken in: what is applied or sent is what is shown */
  const withDraft = (): PlanFile => { take(); return savePlan(file, draft!); };
  const setDays = (day: number, workouts: Workout[]) => { if (draft) setDraft(withPlanDay(draft, day, workouts)); };
  /** the day a workout is dragged over */
  const [over, setOver] = useState<number | null>(null);
  const of = (day: number) => draft?.days.find((d) => d.day === day)?.workouts ?? [];
  /** the workouts past the last of so many weeks */
  const losing = (weeks: number) => (draft?.days ?? []).filter((d) => d.day >= weeks * 7).reduce((a, d) => a + d.workouts.length, 0);
  const phaseWeeks = draft?.phases.reduce((a, p) => a + p.weeks, 0) ?? 0;
  const applications = file.applied.filter((a) => a.plan === open);
  // Each week's load, to tell a week that jumps over the weeks before it.
  const weekSums = draft ? Array.from({ length: draft.weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => of(w * 7 + d)).flat()
    .reduce((a, x) => { const e = estimate(x, anchors); return { s: a.s + e.seconds, m: a.m + e.metres, l: a.l + e.load, n: a.n + 1 }; }, { s: 0, m: 0, l: 0, n: 0 })) : [];
  const loads = weekSums.map((x) => x.l);
  return (
    <div className="plan-split">
      <section className="card plan-library" aria-label={t('Plans')}>
        <div className="plan-library-head">
          <span className="muted small">{tn(file.plans.length, '{n} plan', '{n} plans')}</span>
          <span className="spacer" />
          <button type="button" className="btn primary sm" onClick={() => pick(blankPlan())}>{t('New plan')}</button>
        </div>
        {!file.plans.length && <p className="muted small plan-empty">{t('No plans yet: make one, or import yours from COROS in Settings, Data.')}</p>}
        <ul className="plan-items">
          {file.plans.map((p) => (
            <li key={p.id}>
              <button type="button" className={`plan-item ${open === p.id ? 'on' : ''}`} aria-current={open === p.id || undefined} onClick={() => pick(p)}>
                <span className="plan-item-head"><b>{p.name || t('Plan')}</b>{p.coros && <span className="dot coros-synced" title={t('On COROS')} />}</span>
                <span className="muted small">{tn(p.weeks, '{n} week', '{n} weeks')} · {tn(p.days.reduce((a, d) => a + d.workouts.length, 0), '{n} workout', '{n} workouts')}{p.phases.length ? ` · ${p.phases.map((x) => t(PHASE_WORDS[x.phase])).join(' → ')}` : ''}{corosPlanText(p.coros?.status) ? ` · ${corosPlanText(p.coros?.status)}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="card plan-editor" aria-label={t('Plan')}>
        {!draft ? <p className="muted plan-empty">{t('Pick a plan, or make a new one.')}</p> : (
          <>
            <div className="workout-head">
              <label className="field-col grow"><span className="muted small">{t('Name')}</span><input type="text" maxLength={90} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
              <label className="field-col"><span className="muted small">{t('Weeks')}</span>
                <WeeksField key={draft.id} weeks={draft.weeks} losing={losing}
                  ask={(weeks) => confirm({ title: t('Shorten the plan?'), message: tn(losing(weeks), 'The weeks taken off hold {n} workout: it goes with them.', 'The weeks taken off hold {n} workouts: they go with them.'), confirm: t('Shorten'), danger: true })}
                  onSet={(weeks) => setDraft((d) => (d?.id === draft.id ? { ...d, weeks, days: d.days.filter((x) => x.day < weeks * 7) } : d))} />
              </label>
            </div>
            <label className="field-col"><span className="muted small">{t('Overview')}</span><textarea rows={2} value={draft.overview} onChange={(e) => setDraft({ ...draft, overview: e.target.value })} /></label>
            <div className="plan-phases" role="group" aria-label={t('Phases')}>
              <span className="muted small">{t('Phases')}</span>
              {draft.phases.map((p, i) => (
                <span key={i} className="plan-phase">
                  <select aria-label={t('Phase {n}', { n: i + 1 })} value={p.phase} onChange={(e) => setDraft({ ...draft, phases: draft.phases.map((x, j) => (j === i ? { ...x, phase: e.target.value as Phase } : x)) })}>
                    {PHASES.map((ph) => <option key={ph} value={ph}>{t(PHASE_WORDS[ph])}</option>)}
                  </select>
                  <input type="number" min={1} max={52} aria-label={t('Weeks of phase {n}', { n: i + 1 })} style={{ width: 56 }} value={p.weeks} onChange={(e) => setDraft({ ...draft, phases: draft.phases.map((x, j) => (j === i ? { ...x, weeks: Math.max(1, Math.round(Number(e.target.value) || 1)) } : x)) })} />
                  <button type="button" className="btn icon sm" aria-label={t('Remove phase {n}', { n: i + 1 })} onClick={() => setDraft({ ...draft, phases: draft.phases.filter((_, j) => j !== i) })}>✕</button>
                </span>
              ))}
              <button type="button" className="btn sm" onClick={() => setDraft({ ...draft, phases: [...draft.phases, { phase: 'build', weeks: Math.max(1, draft.weeks - phaseWeeks) }] })}>{t('+ Phase')}</button>
              {phaseWeeks !== draft.weeks && <span className="warn-text small">{t('The phases make {n} weeks of the plan’s {weeks}.', { n: phaseWeeks, weeks: draft.weeks })}</span>}
            </div>

            <div className="plan-grid" role="table" aria-label={t('The plan’s weeks')}>
              <div className="plan-grid-row plan-grid-head" role="row">
                <span role="columnheader">{t('Week')}</span>
                {DAYS.map((d) => <span key={d} role="columnheader">{t(d)}</span>)}
                <span role="columnheader">{t('Total')}</span>
              </div>
              {Array.from({ length: draft.weeks }, (_, w) => {
                const phase = phaseOfWeek(draft, w);
                const sum = weekSums[w];
                const rise = loadJump(loads, w);
                return (
                  <div key={w} className="plan-grid-row" role="row">
                    <span className="plan-week" role="rowheader">
                      <b>{t('W{week}', { week: w + 1 })}</b>
                      {phase && <span className={`phase-chip ph-${phase}`}>{t(PHASE_WORDS[phase])}</span>}
                      {w + 1 < draft.weeks && <button type="button" className="link-button small" onClick={() => {
                        const next = draft.days.filter((d) => d.day < (w + 1) * 7 || d.day >= (w + 2) * 7);
                        const copied = draft.days.filter((d) => d.day >= w * 7 && d.day < (w + 1) * 7).map((d) => ({ day: d.day + 7, workouts: d.workouts.map(copyWorkout) }));
                        setDraft({ ...draft, days: [...next, ...copied].sort((a, b) => a.day - b.day) });
                      }}>{t('copy to next')}</button>}
                    </span>
                    {Array.from({ length: 7 }, (_, d) => {
                      const day = w * 7 + d;
                      return (
                        <div key={d} className={`plan-grid-day ${over === day ? 'drop' : ''}`} role="cell" data-day={t(DAYS[d])}
                          onDragOver={(e) => { if (e.dataTransfer.types.includes(CELL_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = e.altKey ? 'copy' : 'move'; setOver(day); } }}
                          onDragLeave={() => setOver((o) => (o === day ? null : o))}
                          onDrop={(e) => {
                            const v = e.dataTransfer.getData(CELL_TYPE);
                            setOver(null);
                            if (!v) return;
                            e.preventDefault();
                            const [from, index] = v.split(':').map(Number);
                            const before = draft;
                            const next = movePlanWorkout(draft, from, index, day, e.altKey);
                            if (next === draft) return;
                            setDraft(next);
                            const what = { name: of(from)[index]?.name || t('Workout'), day: t('week {w}, {day}', { w: w + 1, day: t(DAYS[d]) }) };
                            // Taken back with Undo in the notice, while the same plan is open.
                            notify({ text: e.altKey ? t('{name} copied to {day}.', what) : t('{name} moved to {day}.', what), undo: () => setDraft((x) => (x?.id === before.id ? before : x)) });
                          }}>
                          {of(day).map((x, i) => (
                            <button key={x.id} type="button" className="plan-chip" draggable onClick={() => setCell({ day, index: i })} title={x.description || undefined}
                              aria-label={t('{name}, week {w}, {day}', { name: x.name || t('Workout'), w: w + 1, day: t(DAYS[d]) })}
                              onDragStart={(e) => { e.dataTransfer.setData(CELL_TYPE, `${day}:${i}`); e.dataTransfer.effectAllowed = 'copyMove'; }}>
                              <span className="plan-tile-name">{x.name || t('Workout')}</span>
                              <span className="muted tnum">{estimateText(estimate(x, anchors))}</span>
                            </button>
                          ))}
                          <button type="button" className="plan-grid-add" aria-label={t('Add to week {w}, {day}', { w: w + 1, day: t(DAYS[d]) })} onClick={() => setCell({ day, index: null })}>+</button>
                        </div>
                      );
                    })}
                    <span className="plan-week-total tnum">
                      {sum.n ? <><b>{number(toDistance(sum.m), 1)} {distanceUnit()}</b><span className="muted">{duration(sum.s)}</span><span className="muted">{Math.round(sum.l)} {unit}</span></> : <span className="muted small">{t('rest')}</span>}
                      {rise !== null && <span className="load-jump small" title={t('The load jumps {n} % over the mean of the {weeks} weeks before.', { n: Math.round(rise * 100), weeks: LOAD_JUMP_WEEKS })}>{t('Load +{n} %', { n: Math.round(rise * 100) })}</span>}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="plan-foot">
              {stored && <button type="button" className="btn danger" onClick={async () => {
                if (!(await confirm({ title: t('Delete {name}?', { name: stored.name || t('Plan') }), message: t('The plan is deleted; the days it was applied to keep their workouts.'), confirm: t('Delete'), danger: true }))) return;
                take();
                await save(removePlan(file, stored.id), file);
                void choose(file.plans.find((p) => p.id !== stored.id) ?? null, true);
              }}>{t('Delete')}</button>}
              <span className="spacer" />
              <span className="muted small" role="status">{dirty ? t('Saving…') : t('Saved')}</span>
            </div>

            <div className="plan-actions-grid">
              <div className="plan-action">
                <h3>{t('Apply to the calendar')}</h3>
                <p className="muted small">{t('Its workouts are put on the Log’s calendar, week 1 from the Monday given; each day a copy of its own.')}</p>
                <div className="plan-action-row">
                  <label className="small">{t('From')} <input type="date" value={start} onChange={(e) => { if (e.target.value) { setStart(mondayOfDay(e.target.value)); setRace(''); } }} /></label>
                  <span className="muted small">{t('or to end in the week of')}</span>
                  <label className="small"><input type="date" aria-label={t('Race day')} value={race} onChange={(e) => { setRace(e.target.value); if (e.target.value) setStart(startForEnd(e.target.value, draft.weeks)); }} /></label>
                  <button type="button" className="btn" disabled={!draft.days.length} onClick={async () => {
                    let base = withDraft();
                    // A plan already on these weeks: replaced from the start, not doubled.
                    const over = appliedWithin(base, start, draft.weeks);
                    if (over.length) {
                      const names = over.map((a) => file.plans.find((p) => p.id === a.plan)?.name || t('Plan')).join(', ');
                      if (!(await confirm({ title: t('Replace {names} on the calendar?', { names }), message: t('These weeks have {names} applied: its workouts from {day} on are removed, and this plan put in their place.', { names, day: dayLong(start) }), confirm: t('Replace'), danger: true }))) return;
                      for (const a of over) base = unapplyPlan(base, a.id, start);
                    }
                    // The race day kept with it when the plan was set to end in its week: the forecast's day.
                    const { file: next } = applyPlan(base, draft.id, start, race && startForEnd(race, draft.weeks) === start ? race : undefined);
                    await save(next, file);
                    notify({ text: t('{name} applied from {day}: see the Log.', { name: draft.name || t('Plan'), day: dayLong(start) }) });
                  }}>{t('Apply from {day}', { day: dayLong(start) })}</button>
                </div>
                {applications.length > 0 && (
                  <ul className="plan-applied">
                    {applications.map((a) => (
                      <li key={a.id}>
                        <div className="plan-applied-head">
                          <span className="small">{t('Applied from {day}', { day: dayLong(a.start) })}{a.race ? ` · ${t('race on {day}', { day: dayLong(a.race) })}` : ''}</span>
                          <button type="button" className="btn sm" onClick={async () => {
                            if (!(await confirm({ title: t('Take the plan off the calendar?'), message: t('Its workouts from today on are removed; the days gone by stay.'), confirm: t('Take off'), danger: true }))) return;
                            await save(unapplyPlan(file, a.id, today), file);
                          }}>{t('Take off from today')}</button>
                        </div>
                        <Progress weeks={appliedProgress(file, a.id, runs, anchors, today)} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="plan-action">
                <h3>{t('Send to COROS')}</h3>
                <p className="muted small">{t('COROS takes a plan of {lo} to {hi} weeks starting within {n} days; the plan then runs on its calendar and the watch.', { lo: PLAN_WEEKS[0], hi: PLAN_WEEKS[1], n: PLAN_START_WITHIN })}</p>
                <div className="plan-action-row">
                  <label className="small">{t('Start')} <input type="date" value={corosStart} min={today} max={dayAfter(today, PLAN_START_WITHIN)} onChange={(e) => e.target.value && setCorosStart(e.target.value)} /></label>
                  <button type="button" className="btn" disabled={busy || demo || planProblems(draft, corosStart, today).length > 0} title={demo ? t('Off in the demo') : undefined} onClick={async () => {
                    setBusy(true);
                    notify({ text: await withCoros(async (call) => {
                      const { file: next, report } = await sendPlan(withDraft(), draft.id, corosStart, call, today);
                      await save(next, file);
                      return exportText(report);
                    }) });
                    setBusy(false);
                  }}>{t('Send the plan')}</button>
                </div>
                {planProblems(draft, corosStart, today).map((p) => <p key={p} className="warn-text small">{t(PLAN_PROBLEM_WORDS[p])}</p>)}
              </div>
            </div>
          </>
        )}
      </section>
      {cell && draft && (
        <WorkoutDialog
          title={t('Week {w}, {day}', { w: Math.floor(cell.day / 7) + 1, day: t(DAYS[cell.day % 7]) })}
          anchors={anchors}
          initial={cell.index === null ? blankWorkout() : structuredClone(of(cell.day)[cell.index])}
          library={cell.index === null ? file.library : undefined}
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
    </div>
  );
}

/**
 * How a plan applied went so far (the model's suggestion: how an applied plan is carried out): week by week the
 * workouts due, done as planned, short, beyond and missed, and the distance run against the distance planned.
 */
function Progress({ weeks }: { weeks: WeekProgress[] }) {
  const due = weeks.reduce((a, w) => a + w.due, 0);
  if (!due) return <p className="muted small">{t('Nothing of it due yet.')}</p>;
  const sum = (k: 'done' | 'under' | 'over' | 'missed' | 'planned' | 'run') => weeks.reduce((a, w) => a + w[k], 0);
  const km = (m: number) => number(toDistance(m), 1);
  return (
    <div className="plan-progress">
      <p className="small">{t('So far {done} of {due} as planned, {under} short, {over} beyond, {missed} missed · {run} of {planned} {unit} run.', { done: sum('done'), due, under: sum('under'), over: sum('over'), missed: sum('missed'), run: km(sum('run')), planned: km(sum('planned')), unit: distanceUnit() })}</p>
      <table className="plan-progress-table small tnum" aria-label={t('The plan as it went, week by week')}>
        <thead><tr><th scope="col">{t('Week')}</th><th scope="col">{t('Due')}</th><th scope="col">{t('As planned')}</th><th scope="col">{t('Short')}</th><th scope="col">{t('Beyond')}</th><th scope="col">{t('Missed')}</th><th scope="col">{t('Run of planned, {unit}', { unit: distanceUnit() })}</th></tr></thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.week}>
              <th scope="row">{t('W{week}', { week: w.week })}</th>
              <td>{w.due}</td><td className="c-done">{w.done}</td><td className={w.under ? 'c-under' : ''}>{w.under}</td><td className={w.over ? 'c-over' : ''}>{w.over}</td><td className={w.missed ? 'c-missed' : ''}>{w.missed}</td>
              <td>{w.due ? `${km(w.run)} / ${km(w.planned)}` : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
