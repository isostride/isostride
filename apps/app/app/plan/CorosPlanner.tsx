'use client';

import { useEffect, useMemo, useState } from 'react';
import { notify } from '@/components';
import { COROS_AHEAD_DAYS, IMPORT_BACK_DAYS, IMPORT_PARTS, importFromCoros, sendPlanned, sendWorkout, takeTheirs, type CorosConnection, type ImportPart, type PlanConflict } from '@/lib/coros';
import { dateText, msg, t, tn } from '@/lib/i18n';
import { daysBetween, isStructured, todayDay, type PlanFile } from '@/lib/plan';
import { COROS_STATE_WORDS, corosState, exportText, importText, withCoros } from './corosLink';
import { usePlanner } from './usePlanner';
import { SPORT_WORDS, dayText } from './words';

const dayShort = (day: string) => dayText(day, { weekday: 'short', day: 'numeric', month: 'short' });
const PART_WORDS: Record<ImportPart, string> = { schedule: msg('The calendar'), library: msg('The library'), plans: msg('The plans') };
/** What an import reads unless the runner picks more, remembered in the browser (the model's choice: the calendar alone, the quickest; a large library is read workout by workout). */
// i18n-ignore
const PARTS_KEY = 'isostride.corosImportParts';

/**
 * The planner with COROS, in Settings › Data in the COROS card, beside its runs (moved there, as the runner asked):
 * the planner's file read here, the connection given by the card it is in, so connecting there enables it at once.
 */
export function CorosPlanner({ conn }: { conn: CorosConnection | null }) {
  const planner = usePlanner(null);
  return planner.file ? <CorosPlan file={planner.file} save={planner.save} demo={planner.demo} conn={conn} /> : null;
}

/**
 * COROS both ways through its MCP server (the runner wanted import and export through it): the
 * import of its schedule, its library of workouts and its plans, and the export of what is planned here and not on
 * COROS yet, or changed here since; what COROS's tools cannot do (move or remove a workout) said where it matters.
 */
function CorosPlan({ file, save, demo, conn }: { file: PlanFile; save: (f: PlanFile) => Promise<void>; demo: boolean; conn: CorosConnection | null }) {
  const [work, setWork] = useState<string | null>(null);
  /** the part whose task runs, its progress said there */
  const [where, setWhere] = useState<'import' | 'send'>('import');
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  /** what the last import found changed here and on COROS, each until the runner chooses */
  const [conflicts, setConflicts] = useState<PlanConflict[]>([]);
  const [parts, setParts] = useState<ImportPart[]>(['schedule']);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(PARTS_KEY) ?? 'null'); if (Array.isArray(v) && v.length) setParts(IMPORT_PARTS.filter((p) => v.includes(p))); } catch { /* the default */ } }, []);
  const togglePart = (p: ImportPart, on: boolean) => {
    const next = IMPORT_PARTS.filter((x) => (x === p ? on : parts.includes(x)));
    setParts(next);
    try { localStorage.setItem(PARTS_KEY, JSON.stringify(next)); } catch { /* not kept */ }
  };
  const settle = (c: PlanConflict) => setConflicts((cs) => cs.filter((x) => x !== c));
  const today = todayDay();
  // What may go: the planned workouts from today to 90 days on, of a run or a trail run, not of a plan of COROS, not there as they are.
  const days = useMemo(() => file.schedule.filter((p) => p.day >= today && daysBetween(today, p.day) <= COROS_AHEAD_DAYS && isStructured(p.workout.sport) && !p.workout.coros?.planId && corosState(p.workout) !== 'synced'), [file, today]);
  const library = useMemo(() => file.library.filter((w) => isStructured(w.sport) && corosState(w) !== 'synced'), [file]);
  const picked = chosen ?? new Set(days.map((p) => p.id));
  /** off in the demo: the card it is in says why */
  const off = demo;

  /** A task with COROS, its progress shown while it runs and what it did told after. */
  const withWork = async (part: 'import' | 'send', what: string, task: Parameters<typeof withCoros>[0]) => {
    setWhere(part);
    setWork(what);
    notify({ text: await withCoros(task) });
    setWork(null);
  };
  const doImport = () => withWork('import', t('Reading COROS…'), async (call) => {
    const { file: next, report } = await importFromCoros(file, call, { today, parts, progress: (what, done, total) => setWork(`${t(PART_WORDS[what])} · ${done + 1} / ${total}`) });
    await save(next);
    setConflicts(report.conflicts);
    return importText(report);
  });
  const doSend = () => withWork('send', t('Sending to COROS…'), async (call) => {
    const { file: next, report } = await sendPlanned(file, [...picked], call, today);
    await save(next);
    setChosen(null);
    return exportText(report);
  });
  const doSendLibrary = () => withWork('send', t('Sending to COROS…'), async (call) => {
    let next = file;
    const texts: string[] = [];
    for (const w of library) {
      const r = await sendWorkout(next, w.id, call);
      next = r.file;
      texts.push(exportText(r.report));
      if (r.report.stopped) break;
    }
    await save(next);
    return texts.join(' ');
  });

  return (
    <div className="plan-coros" aria-label={t('Workouts and plans with COROS')} role="group">
      {conflicts.length > 0 && (
        <section className="integration-part plan-conflicts" aria-label={t('Changed here and on COROS')}>
          <h3>{t('Changed here and on COROS')}</h3>
          <p className="muted small">{t('The import kept these as they are here. Take COROS’s version of each, or keep yours.')}</p>
          <ul className="plan-send-list">
            {conflicts.map((c) => (
              <li key={`${c.kind}-${c.id}`} className="plan-conflict">
                <span className="small"><b>{c.name || t('Workout')}</b> <span className="muted">· {c.kind === 'scheduled' ? t('on {day}', { day: dayShort(c.day) }) : c.kind === 'library' ? t('in the library') : t('a plan')}</span></span>
                <span className="spacer" />
                <button type="button" className="btn sm" onClick={async () => { await save(takeTheirs(file, c)); settle(c); }}>{t('Take COROS’s')}</button>
                <button type="button" className="btn sm" onClick={() => settle(c)}>{t('Keep mine')}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="integration-part" aria-label={t('Import from COROS')}>
        <span className="integration-way">{t('From COROS')}</span>
        <h3>{t('Workouts and plans')}</h3>
        <p className="muted small">{t('Brings your COROS calendar ({back} days back to {ahead} days ahead), your workout library and your plans, each with its steps. What you changed here since is kept as it is here; what COROS no longer has goes.', { back: IMPORT_BACK_DAYS, ahead: COROS_AHEAD_DAYS })}</p>
        <div className="plan-import-parts" role="group" aria-label={t('What to import')}>
          {IMPORT_PARTS.map((p) => (
            <label key={p} className="small"><input type="checkbox" checked={parts.includes(p)} onChange={(e) => togglePart(p, e.target.checked)} /> {t(PART_WORDS[p])}</label>
          ))}
        </div>
        <p className="muted small">{t('The library and the plans are read workout by workout: a large library takes a while.')}</p>
        <div className="plan-action-row">
          <button type="button" className="btn primary" disabled={!conn || !!work || !!off || !parts.length} onClick={doImport}>{t('Import from COROS')}</button>
          {file.imported && <span className="muted small">{t('Last imported {when}', { when: dateText(file.imported, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}</span>}
        </div>
        {work && where === 'import' && <span className="muted small" role="status">{work}</span>}
      </section>

      <section className="integration-part" aria-label={t('Send to COROS')}>
        <span className="integration-way to">{t('To COROS')}</span>
        <h3>{t('Planned here')}</h3>
        <div className="plan-send-part" aria-label={t('Send the calendar to COROS')} role="group">
          <h4>{t('The calendar')}</h4>
          <p className="muted small">{t('The planned runs from today to {n} days ahead that COROS has not got, or that you changed here since. On the watch after its next sync.', { n: COROS_AHEAD_DAYS })}</p>
          {!days.length ? <p className="muted small">{t('Nothing to send: COROS has every planned run as it is here.')}</p> : (
            <ul className="plan-send-list">
              {days.map((p) => (
                <li key={p.id}>
                  <label className="small">
                    <input type="checkbox" checked={picked.has(p.id)} onChange={(e) => { const s = new Set(picked); if (e.target.checked) s.add(p.id); else s.delete(p.id); setChosen(s); }} />
                    <span><b>{dayShort(p.day)}</b> {p.workout.name} <span className="muted">· {t(SPORT_WORDS[p.workout.sport])} · {t(COROS_STATE_WORDS[corosState(p.workout)])}{p.workout.coros?.date && p.workout.coros.date !== p.day ? ` · ${t('moved here from {day}', { day: dayShort(p.workout.coros.date) })}` : ''}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div className="plan-action-row">
            <button type="button" className="btn primary" disabled={!conn || !!work || !!off || !picked.size} onClick={doSend}>{tn(picked.size, 'Send {n} workout', 'Send {n} workouts')}</button>
          </div>
          <p className="muted small">{t('COROS’s tools cannot move or remove a workout on its calendar: one moved here is put on its new day, and you remove the old one in the COROS app. A workout of a plan of COROS is changed in the COROS app.')}</p>
        </div>
        <div className="plan-send-part" aria-label={t('Send the library to COROS')} role="group">
          <h4>{t('The library')}</h4>
          <p className="muted small">{library.length ? tn(library.length, '{n} workout of the library is not on COROS as it is here.', '{n} workouts of the library are not on COROS as they are here.') : t('COROS has every run of the library as it is here.')}</p>
          <div className="plan-action-row">
            <button type="button" className="btn" disabled={!conn || !!work || !!off || !library.length} onClick={doSendLibrary}>{t('Send the library')}</button>
          </div>
        </div>
        {work && where === 'send' && <span className="muted small" role="status">{work}</span>}
      </section>
    </div>
  );
}
