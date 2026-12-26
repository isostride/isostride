'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { CellBar, EditButton, Expandable, ReadError, columnPath, notify, useMetrics, useToday, useWidth, WithExpandedHeight } from '@/components';
import { useRouter, useSearchParams } from 'next/navigation';
import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useOpenFolder, runInWorker, watchJob } from '@/lib/client';
import { distanceUnit, locale, localeTag, msg, number, paceUnit, t, tn, toDistance } from '@isostride/core/i18n';
import { MOTION_CHANGED, PATHS, readJson, isOutdated, markRunsSeen, readManifest, readNewRuns, type Manifest } from '@isostride/core/fs';
import { type RunsIndex, ALGORITHM_VERSION } from '@isostride/core/kernel';
import { date, duration, km, pace, time } from '@isostride/core/format';
import { readGear, type Gear, readRunTags, saveRunTag, tagKindsOf, type RunTag, type RunTagsFile } from '@isostride/core/gear';
import { TagEditor } from './run/TagEditor';
import { NO_SEARCH, addDays, isSearching, isoWeek, localDay, matchesSearch, mondayOf, monthsOf, runTagValue, searchFromParams, searchToParams, weeksOf, type LogWeek, type RunSearch } from '@isostride/core/log';
import type { IndexedRun } from '@isostride/core/kernel';
import { DEFAULT_LOG, LOAD_MODELS, SCREENS_CHANGED, readScreens, readSettings, today as todayOf, type DayNotes, type LogShown, type Measurement } from '@isostride/core/settings';
import type { MetricInfo } from '@isostride/core/kernel';
import type { DayVideo } from './motion/days';
import { MeasureChip, NOTE, NoteChip, useDayNotes, useMeasurements, useSaveMeasurements } from './measures/Measures';
import { LOAD_JUMP_WEEKS, complianceOf, estimate, loadJump, matchRuns, movePlanned, copyPlanned, todayDay, type Anchors, type Compliance, type DoneRun, type Planned } from '@isostride/core/plan';
import { usePlanner } from './plan/usePlanner';
import { COMPLIANCE_WORDS, estimateText } from '@isostride/core/planner';

/** The video of a day, by its mark. */
function VideoChip({ v }: { v: DayVideo }) {
  const label = v.score === null ? t('Video: {name}', { name: v.name }) : t('Video: {name}, {score} of 100', { name: v.name, score: number(v.score, 0) });
  return (
    <Link href={`/motion?id=${encodeURIComponent(v.id)}`} className="measure-chip video-chip" title={label} aria-label={label}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h12v12H3zM15 10l6-3v10l-6-3" /></svg>
      <span>{v.name}</span>{v.score !== null && <b className="tnum">{number(v.score, 0)}</b>}
    </Link>
  );
}

// The day's dialog, loaded when a day is opened: the Log's screen stays within its budget of scripts.
const MeasureDay = dynamic(() => import('./measures/MeasureDay').then((m) => m.MeasureDay), { ssr: false });
// The day's plan, loaded when a day's plan is opened (need "Training planner").
const PlanDay = dynamic(() => import('./plan/PlanDay').then((m) => m.PlanDay), { ssr: false });

/** A planned workout as the calendar shows it: what it comes to, and how it went. */
interface PlannedTile { p: Planned; seconds: number; metres: number; load: number; status: Compliance; ratio: number | null; run: string | null }

/** The view of the Runs screen, remembered in the browser. */
const VIEW_KEY = 'strideprism.runsView';
/** The type of a planned workout dragged over the calendar. */
// i18n-ignore
const PLANNED_TYPE = 'application/x-isostride-planned';
/** How a planned workout went, as a mark before its name: done, short of it, beyond it, missed. */
// i18n-ignore
const PLAN_MARKS: Partial<Record<Compliance, string>> = { done: '✓', under: '▼', over: '▲', missed: '✕' };
const DAY_NAMES = [msg('Mon'), msg('Tue'), msg('Wed'), msg('Thu'), msg('Fri'), msg('Sat'), msg('Sun')];
const dayNumber = (d: string) => Number(d.slice(8));
/** The calendar's dates day first: British in English ("23 Nov"), else the language's own ("23 lis"). */
const calendarTag = () => (locale() === 'en' ? 'en-GB' : localeTag());
const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(calendarTag(), { day: 'numeric', month: 'short' });
/** A month and its year as a heading: "November 2026", "Listopad 2026". */
const monthName = (d: string) => {
  const s = new Date(`${d}T12:00:00`).toLocaleDateString(calendarTag(), { month: 'long', year: 'numeric' });
  return s.charAt(0).toLocaleUpperCase(localeTag()) + s.slice(1);
};
/** A week's dates: "21–27 Sept", or "28 Sept – 4 Oct" across two months. */
const weekDates = (a: string, b: string) => (a.slice(0, 7) === b.slice(0, 7) ? `${dayNumber(a)}–${shortDate(b)}` : `${shortDate(a)} – ${shortDate(b)}`);
/** A distance in the unit shown (km or mi), whole from 100 on; its unit is distanceUnit(). */
const kmOf = (m: number) => number(toDistance(m), toDistance(m) >= 100 ? 0 : 1);
/** The source of a run's heart rate: a strap by its name, or the watch's wrist sensor ("wrist (PACE 4)", as the context names it). */
const hrFrom = (source: string) => { const m = /^wrist \((.*)\)$/.exec(source); return m ? t('wrist ({device})', { device: m[1] }) : source; };

/** The planned workouts by day, each with what it comes to and how it went against the run it was done with. */
function planTiles(schedule: Planned[], runs: DoneRun[], anchors: Anchors | null, today: string): Map<string, PlannedTile[]> {
  const by = new Map<string, PlannedTile[]>();
  if (!anchors) return by;
  const matched = matchRuns(schedule, runs, anchors);
  for (const p of schedule) {
    const e = estimate(p.workout, anchors);
    const c = complianceOf(p, e, matched.get(p.id) ?? null, today);
    by.set(p.day, [...(by.get(p.day) ?? []), { p, seconds: e.seconds, metres: e.metres, load: e.load, status: c.status, ratio: c.ratio, run: matched.get(p.id)?.id ?? null }]);
  }
  return by;
}

/**
 * The Log (the Runs screen until it became a calendar where measurements are added too, a run being a measurement
 * as well, named "Log"): the runs and the runner's measurements, by day, in a calendar or a list.
 */
export default function RunsPageWrapper() {
  return <Suspense><RunsPage /></Suspense>;
}

function RunsPage() {
  useLocale();
  const { folder, handle } = useOpenFolder();
  const router = useRouter();
  const params = useSearchParams();
  const actionDone = useRef(false);
  const [index, setIndex] = useState<RunsIndex | null>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [gear, setGear] = useState<Gear[]>([]);
  const [tags, setTags] = useState<RunTagsFile | null>(null);
  // The unit of the load model chosen in Settings (requirement "Load model chosen in Settings").
  const [loadUnit, setLoadUnit] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  /** the runs an import added that the runner has not opened (requirement "New runs marked new") */
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  /** the folder read: until then nothing is drawn, so nothing comes in above what was drawn */
  const [loaded, setLoaded] = useState(false);
  /** the folder could not be read: said, with a way to try again */
  const [failed, setFailed] = useState(false);
  /** the runner's measurements and changes, by day (core/settings/measurements), and the day open */
  const [measures, setMeasures] = useMeasurements();
  const [measureDay, setMeasureDay] = useState<string | null>(null);
  /** what the day's dialog opens with picked to add (?add=, from Settings) */
  const [measureAdd, setMeasureAdd] = useState<string | undefined>(undefined);
  const [measureStatus, setMeasureStatus] = useState<string | null>(null);
  const saveMeasures = useSaveMeasurements(setMeasureStatus);
  /** the runner's notes of days (core/settings/dayNotes) */
  const [notes, saveNote] = useDayNotes(setMeasureStatus);
  // What the calendar shows beside the runs, set in Settings › Screens › Log (the switches moved there from the Log's head);
  // null until read, the calendar not centred before.
  const [shown, setShown] = useState<LogShown | null>(null);
  useEffect(() => {
    const read = () => { readScreens(folder).then((f) => setShown(f.log)).catch(() => setShown({ ...DEFAULT_LOG })); };
    read();
    window.addEventListener(SCREENS_CHANGED, read);
    return () => window.removeEventListener(SCREENS_CHANGED, read);
  }, [folder]);
  const showMeasures = shown?.measurements ?? DEFAULT_LOG.measurements;
  const { catalog } = useMetrics();
  // The planner's workouts on the calendar (need "Training planner": in the Log and on a Plan screen).
  const planner = usePlanner(index);
  const [planDay, setPlanDay] = useState<string | null>(null);
  const showPlan = shown?.plan ?? DEFAULT_LOG.plan;
  const doneRuns = useMemo<DoneRun[]>(() => (index?.runs ?? []).map((r) => ({ id: r.id, day: localDay(r.startTime), distance: r.distance, duration: r.duration, laps: r.laps })), [index]);
  // The day changes while the Log stands open: this week, today and what is still ahead follow it.
  const today = useToday();
  const plannedByDay = useMemo(() => planTiles(planner.file?.schedule ?? [], doneRuns, planner.anchors, today), [planner.file, planner.anchors, doneRuns, today]);
  const lastPlanned = showPlan ? planner.file?.schedule.at(-1)?.day : undefined;
  const measuresByDay = useMemo(() => {
    const by = new Map<string, Measurement[]>();
    for (const m of measures?.measurements ?? []) by.set(m.day, [...(by.get(m.day) ?? []), m]);
    return by;
  }, [measures]);
  /** the calendar of weeks (the default) or the table of runs */
  const [view, setView] = useState<'calendar' | 'list'>('calendar');
  useEffect(() => { try { if (localStorage.getItem(VIEW_KEY) === 'list') setView('list'); } catch { /* the default */ } }, []);
  const choose = (v: 'calendar' | 'list') => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* not kept */ } };
  // The search of the runs, kept in the link.
  const [search, setSearch] = useState<RunSearch>(() => searchFromParams(new URLSearchParams(params.toString())));
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchToParams(search, new URLSearchParams(location.search)).toString();
      if (location.search.replace(/^\?/, '') !== next) window.history.replaceState(null, '', `${location.pathname}${next ? `?${next}` : ''}`);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const match = (r: IndexedRun) => matchesSearch(r, search);

  /** the videos analysed on the Motion screen, by day; its code is loaded only where there is one */
  const [videos, setVideos] = useState<Map<string, DayVideo[]>>(new Map());
  const readVideos = useCallback(async () => {
    try {
      return (await folder.list(PATHS.motion)).length ? await (await import('./motion/days')).videosByDay({ folder, handle }) : new Map<string, DayVideo[]>();
    } catch { return new Map<string, DayVideo[]>(); }
  }, [folder, handle]);
  useEffect(() => {
    let live = true;
    const again = () => { void readVideos().then((v) => { if (live) setVideos(v); }); };
    window.addEventListener(MOTION_CHANGED, again);
    return () => { live = false; window.removeEventListener(MOTION_CHANGED, again); };
  }, [readVideos]);

  // Everything the screen shows read first, then set at once: the list and its columns drawn once, not
  // widening as the gear, the tags and the load's unit come in one after another (layout shift 0:
  // the runner saw all the columns shift on entering Runs).
  const load = useCallback(async () => {
    const [i, m, g, tg, s, n, v] = await Promise.all([readJson<RunsIndex>(folder, PATHS.runsIndex), readManifest(folder), readGear(folder), readRunTags(folder), readSettings(folder), readNewRuns(folder), readVideos()]);
    setVideos(v);
    setIndex(i);
    setFresh(new Set(n));
    setManifest(m);
    setGear(g);
    setTags(tg);
    setLoadUnit(LOAD_MODELS.find((x) => x.key === s.performance.load)?.unit ?? '');
    setLoaded(true);
  }, [folder, readVideos]);

  const saveTag = async (runId: string, tag: RunTag) => {
    if (!tags) return;
    await saveRunTag(folder, runId, tag);
    await runInWorker('context', handle);
    setEditing(null);
    await load();
  };

  const reload = useCallback(() => { setFailed(false); load().catch(() => setFailed(true)); }, [load]);
  useEffect(() => { reload(); }, [reload]);

  // A job started before this screen opened (or from another screen) keeps showing its progress,
  // and the list reloads when it ends.
  useEffect(() => {
    let was = false;
    return watchJob((j) => {
      if (j && (j.job === 'import' || j.job === 'recompute' || j.job === 'demo')) {
        was = true;
        setProgress({ done: j.done, total: j.total });
      } else if (was) {
        was = false;
        setProgress(null);
        load();
      }
    });
  }, [load]);

  // A link to a day (?day=, from Settings, with what to add as ?add=): the calendar at its week, the day open.
  const dayDone = useRef(false);
  useEffect(() => {
    const day = params.get('day');
    if (!loaded || dayDone.current || !day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    dayDone.current = true;
    setView('calendar');
    setMeasureAdd(params.get('add') ?? undefined);
    setMeasureDay(day);
    requestAnimationFrame(() => document.querySelector(`[data-week="${mondayOf(day)}"]`)?.scrollIntoView({ block: 'center' }));
  }, [loaded, params]);

  // An old link with ?action=import opens the Data tab of Settings (the import runs by itself).
  useEffect(() => {
    if (params.get('action') === 'import' && !actionDone.current) {
      actionDone.current = true;
      router.replace('/settings');
    }
  });

  const runs = [...(index?.runs ?? [])].reverse();
  /** The longest run, the scale of the distance bars of the list. */
  const longest = Math.max(1, ...runs.map((r) => r.distance ?? 0));
  const totalKm = toDistance(runs.reduce((a, r) => a + r.distance, 0));
  // Back to the first measurement or note too, when it is older than every run.
  const firstMeasure = showMeasures ? [measures?.measurements?.[0]?.day, Object.keys(notes ?? {})[0]].filter((d) => d !== undefined).sort()[0] : undefined;
  // To the first video as well, a year before the first run at most: a camera whose clock was never set dates its videos decades back.
  const showVideos = shown?.videos ?? DEFAULT_LOG.videos;
  const oldest = index?.runs[0] ? addDays(localDay(index.runs[0].startTime), -365) : undefined;
  const firstVideo = showVideos && oldest ? [...videos.keys()].sort().find((d) => d >= oldest) : undefined;
  const since = [firstMeasure, firstVideo].filter((d) => d !== undefined).sort()[0];
  const weeks = useMemo(() => weeksOf(index?.runs ?? [], today, since, lastPlanned), [index, today, since, lastPlanned]);
  // The weeks to come whose load jumps over the 4 weeks before (the model's suggestion of a warning
  // of a jump in load): a week gone by stands at its runs' load, this week and those after at the planned, or the run when more.
  const jumps = useMemo(() => {
    const out = new Map<string, number>();
    if (!showPlan || !planner.anchors) return out;
    const ws = [...weeks].sort((a, b) => a.start.localeCompare(b.start));
    const loads = ws.map((w) => {
      const done = w.days.flatMap((d) => d.runs).reduce((sum, r) => sum + (r.load ?? 0), 0);
      const planned = w.days.flatMap((d) => plannedByDay.get(d.date) ?? []).reduce((sum, x) => sum + x.load, 0);
      return w.days[6].date < today ? done : Math.max(done, planned);
    });
    ws.forEach((w, i) => {
      if (w.days[6].date < today || !w.days.some((d) => plannedByDay.has(d.date))) return;
      const rise = loadJump(loads, i);
      if (rise !== null) out.set(w.start, rise);
    });
    return out;
  }, [weeks, plannedByDay, showPlan, planner.anchors, today]);
  /** the race days of the plans applied, with their plans' names */
  const races = useMemo(() => new Map((planner.file?.applied ?? []).filter((a) => a.race).map((a) => [a.race!, planner.file!.plans.find((p) => p.id === a.plan)?.name ?? ''])), [planner.file]);
  /** the calendar is drawn with runs, or with a plan before the first run */
  const hasCalendar = runs.length > 0 || (showPlan && !!planner.file?.schedule.length);
  // The calendar opens at this week, in the middle of the screen (the runner asked for it): the weeks gone by below it,
  // the plan's weeks to come above. Once, when the runs and the plan are drawn (the plan's weeks, read apart, would
  // push this week down); a link to a day opens at that day's week instead.
  const centred = useRef(false);
  useEffect(() => {
    if (centred.current || !loaded || !shown || !hasCalendar || view !== 'calendar' || (showPlan && !planner.file) || params.get('day')) return;
    centred.current = true;
    requestAnimationFrame(() => document.querySelector('.cal-week.current')?.scrollIntoView({ block: 'center' }));
  }, [loaded, shown, hasCalendar, view, showPlan, planner.file, params]);
  // The kinds of tag the filter offers, with the values the runs carry, the most carried first.
  const tagKinds = useMemo(() => (tags ? tagKindsOf(tags.dictionary) : []).map((k) => {
    const count = new Map<string, number>();
    for (const r of index?.runs ?? []) { const v = runTagValue(r, k.id); if (v) count.set(v, (count.get(v) ?? 0) + 1); }
    return { id: k.id, name: k.own ?? t(k.name), values: [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]) => v) };
  }), [tags, index]);

  return (
    <div className="page wide-page">
      <div className="page-head">
        <h1>{t('Log')}</h1>
        <span className="spacer" />
        {hasCalendar && (
          <div className="segmented" role="radiogroup" aria-label={t('View')}>
            {([['calendar', msg('Calendar')], ['list', msg('List')]] as const).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={view === k} className={view === k ? 'on' : ''} onClick={() => choose(k)}>{t(l)}</button>
            ))}
          </div>
        )}
      </div>

      {isOutdated(manifest) && (
        <div className="banner warn">
          {t('⚠ The data of this folder were built with algorithm v{old}; this app is v{now}: they are rebuilt by themselves now.', { old: manifest!.algorithmVersion, now: ALGORITHM_VERSION })}
        </div>
      )}
      {progress && (
        <div className="card" style={{ padding: '10px 14px', marginBottom: 14 }}>
          <span className="muted">{t('Working in the background · {done} / {total} files', { done: progress.done, total: progress.total || '…' })}</span>
          <div className="progress"><div style={{ width: progress.total ? `${(100 * progress.done) / progress.total}%` : '3%' }} /></div>
        </div>
      )}

      {runs.length > 0 && <WeeksAtAGlance weeks={weeks} runs={runs.length} totalKm={totalKm} since={runs[runs.length - 1].startTime} />}

      {runs.length > 0 && (
        <RunsToolbar search={search} onSearch={setSearch} found={runs.filter(match).length} total={runs.length}
          kinds={tagKinds} months={view === 'calendar' ? monthsOf(weeks).map((m) => m.month) : []} />
      )}
      {loaded && runs.some((r) => fresh.has(r.id)) && (
        <div className="new-runs-bar">
          <span className="new-chip">{t('New')}</span>
          <span className="muted small">{tn(runs.filter((r) => fresh.has(r.id)).length, '{n} run added since you last looked; it stays marked until you open it, a week at most.', '{n} runs added since you last looked; each stays marked until you open it, a week at most.')}</span>
          <button type="button" className="link-button small" onClick={async () => { await markRunsSeen(folder, 'all'); setFresh(new Set()); }}>{t('Mark as seen')}</button>
        </div>
      )}
      {failed && !loaded && <ReadError onRetry={reload} />}
      {!loaded ? null : hasCalendar && (view === 'calendar' || runs.length === 0) ? <Calendar weeks={weeks} match={match} searching={isSearching(search)} loadUnit={loadUnit} fresh={fresh} measures={showMeasures ? measuresByDay : null} notes={showMeasures ? notes : null} videos={showVideos ? videos : null} catalog={catalog} onDay={(d, add) => { setMeasureStatus(null); setMeasureAdd(add); setMeasureDay(d); }}
        plan={showPlan && planner.anchors ? plannedByDay : null} onPlanDay={setPlanDay} jumps={jumps} races={showPlan ? races : null}
        onDropPlanned={(id, day, copy) => {
          const before = planner.file;
          const p = before?.schedule.find((x) => x.id === id);
          if (!before || !p) return;
          const after = copy ? copyPlanned(before, id, day) : movePlanned(before, id, day);
          void planner.save(after, before);
          // Taken back with Undo in the notice (the model's suggestion).
          const what = { name: p.workout.name || t('Workout'), day: shortDate(day) };
          notify({ text: copy ? t('{name} copied to {day}.', what) : t('{name} moved to {day}.', what), undo: () => { void planner.save(before, after); } });
        }} /> : (
      <div className="card">
        {runs.length === 0 ? (
          <div className="empty">{index ? t('No runs yet.') : t('Nothing imported yet.')} {t('Put your FIT files in this folder (or its fit/ subfolder): they are imported by themselves. The')} <Link href="/settings">{t('Data')}</Link> {t('tab of Settings shows the import and the files that could not be read.')}</div>
        ) : (
          <table className="data runs-table">
            <thead>
              <tr>
                <th>{t('Date')}</th><th className="wide-col">{t('Start')}</th><th className="wide-col">{t('Title')}</th><th className="num">{t('Distance {unit}', { unit: distanceUnit() })}</th><th className="num">{t('Time')}</th><th className="num">{t('Pace {unit}', { unit: paceUnit() })}</th><th className="num wide-col">{t('Avg HR')}</th><th className="wide-col">{t('HR from')}</th><th className="wide-col">{t('Shoes')}</th><th className="wide-col">{t('Tags')}</th><th className="num wide-col">{t('Load')}{loadUnit ? ` ${loadUnit}` : ''}</th><th className="wide-col" />
              </tr>
            </thead>
            <tbody>
              {runs.filter(match).map((r) => (
                <Fragment key={r.id}>
                  <tr className="row" onClick={() => router.push(`/run?id=${r.id}`)}>
                    {/* The date is the link for the keyboard: the row opened by a click alone, and Tab reached only its pencil. */}
                    <td className="strong"><Link className="row-link" href={`/run?id=${r.id}`} aria-label={t('Open the run of {date}', { date: `${date(r.startTime)} ${time(r.startTime)}` })} onClick={(e) => e.stopPropagation()}>{date(r.startTime)}</Link>{fresh.has(r.id) && <span className="new-chip">{t('New')}</span>}</td>
                    <td className="muted wide-col">{time(r.startTime)}</td>
                    <td className="wide-col">{r.title ? <span className="title-cell">{r.title}</span> : <span className="muted">–</span>}</td>
                    <td className="num"><CellBar share={r.distance / longest} />{km(r.distance)}</td>
                    <td className="num">{duration(r.duration)}</td>
                    <td className="num strong">{pace(r.avgSpeed)}</td>
                    <td className="num wide-col">{r.avgHeartRate ?? '–'}</td>
                    <td className="wide-col"><span className="chip">{hrFrom((r.heartRateSource ?? r.device).replace('COROS ', ''))}</span></td>
                    <td className="wide-col">{r.shoes ? <span className="chip" title={r.shoesOverridden ? t('set for this run') : t('by date')}>{r.shoes}{r.shoesOverridden ? ' ✎' : ''}</span> : <span className="muted">–</span>}</td>
                    <td className="wide-col">
                      {[...new Set([r.workoutType, r.techniqueCue, ...Object.values(r.tags ?? {})].filter(Boolean))].map((tag) => <span key={tag} className="chip" style={{ marginRight: 4 }}>{tag}</span>)}
                      {r.note && <span className="muted" title={r.note}>✉</span>}
                    </td>
                    <td className="num muted wide-col" title={r.loadEstimated ? t('estimated from the duration: the run lacks what the load model needs') : undefined}>{r.load === null || r.load === undefined ? '–' : `${Math.round(r.load)}${r.loadEstimated ? '*' : ''}`}</td>
                    {/* On a phone the run's own screen edits its tags (Tags and note): the column left out. */}
                    <td className="wide-col">
                      <EditButton name={r.title ?? `${date(r.startTime)} ${time(r.startTime)}`} onClick={(e) => { e.stopPropagation(); setEditing(editing === r.id ? null : r.id); }} />
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
      )}
      {/* A run's tags edited in the app's one editor, in the middle of the screen. */}
      {editing && tags && (() => {
        const r = runs.find((x) => x.id === editing);
        return r ? <TagEditor title={r.title ?? `${date(r.startTime)} ${time(r.startTime)}`} tag={tags.tags[r.id] ?? {}} gear={gear} dictionary={tags.dictionary} onSave={(tag) => saveTag(r.id, tag)} onCancel={() => setEditing(null)} /> : null;
      })()}
      {/* A day's measurements and its note: added, edited, moved and removed in a dialog over the Log. */}
      {planDay && planner.file && planner.anchors && (
        <PlanDay day={planDay} file={planner.file} anchors={planner.anchors} runs={doneRuns.filter((r) => r.day === planDay)} demo={planner.demo} onSave={planner.save} onClose={() => setPlanDay(null)} />
      )}
      {measureDay && measures && (
        <MeasureDay day={measureDay} add={measureAdd} settings={measures} runs={(index?.runs ?? []).filter((r) => localDay(r.startTime) === measureDay).length} catalog={catalog} status={measureStatus}
          note={notes && (notes[measureDay] ?? '')} onNote={(text) => saveNote(measureDay, text)}
          onClose={() => setMeasureDay(null)}
          onCommit={async (change) => { setMeasures(await saveMeasures(change)); await load(); }} />
      )}
    </div>
  );
}

/**
 * The weeks at a glance (statistics per week): this week against the average of the 4 weeks
 * before, all the runs, and the distance of the last 12 weeks as bars, the current one marked.
 */
function WeeksAtAGlance({ weeks: all, runs, totalKm, since }: { weeks: LogWeek[]; runs: number; totalKm: number; since: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [box, width] = useWidth();
  // This week and those before it: the plan's weeks to come, on the calendar too, are not weeks run (with the plan shown,
  // "this week" was the last week planned, at 0 km, and the bars ran on into it).
  const today = useToday();
  const weeks = all.filter((w) => w.start <= today);
  const now = weeks[0];
  const before = weeks.slice(1, 5);
  const avg = before.length ? before.reduce((a, w) => a + w.distance, 0) / before.length : 0;
  const bars = weeks.slice(0, 12).reverse();
  const max = Math.max(1, ...bars.map((w) => w.distance));
  const W = width;
  const bw = W / 12;
  // Fewer than 12 weeks of runs: the bars at the right, the last under its date (they stood at the left, the date alone at the far right).
  const x0 = (12 - bars.length) * bw;
  const change = avg ? Math.round(((now.distance - avg) / avg) * 100) : null;
  return (
    <Expandable as="section" className="card glance" label={t('Weeks at a glance')} title={t('Weeks at a glance')}>
      <div className="glance-figures">
        <div className="glance-now">
          <span className="muted small">{now.current ? t('This week') : t('Week of {date}', { date: shortDate(now.start) })}</span>
          <b className="tnum">{kmOf(now.distance)} {distanceUnit()}</b>
          <span className="muted small tnum">{duration(now.duration)} · {tn(now.count, '{n} run', '{n} runs')}{change !== null && ` · ${t('{change} % vs 4-week avg', { change: `${change >= 0 ? '+' : '−'}${number(Math.abs(change))}` })}`}</span>
        </div>
        <dl className="glance-dl">
          <div><dt>{t('4-week average')}</dt><dd className="tnum">{t('{km} {unit} / week', { km: kmOf(avg), unit: distanceUnit() })}</dd></div>
          <div><dt>{t('All runs')}</dt><dd className="tnum">{tn(runs, '{n} run', '{n} runs')} · {number(totalKm, 0)} {distanceUnit()}</dd></div>
          <div><dt>{t('Since')}</dt><dd>{date(since)}</dd></div>
        </dl>
      </div>
      <div ref={box} className="glance-chart">
        {/* Its height, taller on the whole screen, is read inside the card (components/Expandable). */}
        <WithExpandedHeight height={96}>{(H) => (
          <svg width={W} height={H + 18} role="img" aria-label={t('Distance of the last {n} weeks: {weeks}', { n: number(bars.length), weeks: bars.map((w) => `${shortDate(w.start)} ${kmOf(w.distance)} ${distanceUnit()}`).join(', ') })} onMouseLeave={() => setHover(null)}>
            <line x1={0} x2={W} y1={H} y2={H} stroke="var(--axis)" strokeWidth="1" />
            {bars.map((w, i) => {
              const h = (w.distance / max) * (H - 14);
              return (
                <g key={w.start} className="glance-bar" onMouseEnter={() => setHover(i)}>
                  <rect x={x0 + i * bw} y={0} width={bw} height={H} fill="transparent" />
                  {w.distance > 0 && <path d={columnPath(x0 + i * bw + Math.max(4, (bw - Math.min(24, bw * 0.64)) / 2), Math.min(24, bw * 0.64), H - h, H)} fill={w.current ? 'var(--accent)' : 'var(--series-1)'} opacity={hover === null || hover === i ? 1 : 0.45} />}
                  {(W > 640 || i % 3 === 2 || w.current) && <text x={i === bars.length - 1 ? W - 2 : x0 + i * bw + bw / 2} y={H + 13} fontSize="9.5" textAnchor={i === bars.length - 1 ? 'end' : 'middle'} fill="var(--muted)">{shortDate(w.start)}</text>}
                </g>
              );
            })}
            {hover !== null && (() => {
              const w = bars[hover];
              const x = Math.min(W - 70, Math.max(70, x0 + hover * bw + bw / 2));
              return <text x={x} y={11} fontSize="11" fontWeight="600" textAnchor="middle" fill="var(--text)" stroke="var(--surface)" strokeWidth="3" paintOrder="stroke">{shortDate(w.start)} · {kmOf(w.distance)} {distanceUnit()} · {tn(w.count, '{n} run', '{n} runs')}</text>;
            })()}
          </svg>
        )}</WithExpandedHeight>
        <span className="muted small">{tn(bars.length, 'Distance per week, the last {n} week', 'Distance per week, the last {n} weeks')}</span>
      </div>
    </Expandable>
  );
}

/**
 * The calendar of runs: a row per week, newest first, Monday to Sunday, each
 * run a tile in its day opening the run, the month named where it begins, the week's totals at the end.
 */
function Calendar({ weeks, match, searching, loadUnit, fresh, measures, notes, videos, catalog, onDay, plan, onPlanDay, onDropPlanned, jumps, races }: {
  weeks: LogWeek[]; match: (r: IndexedRun) => boolean; searching: boolean; loadUnit: string; fresh: Set<string>;
  /** the runner's measurements by day; null when hidden */
  measures: Map<string, Measurement[]> | null;
  /** the runner's notes by day; null when hidden, as the measurements are, or not read */
  notes: DayNotes | null;
  /** the videos analysed on the Motion screen by day; null when hidden */
  videos: Map<string, DayVideo[]> | null;
  catalog: readonly MetricInfo[];
  /** a day opened, to see, add, edit or remove its measurements and its note; `add`: what it opens with picked */
  onDay: (day: string, add?: string) => void;
  /** the planned workouts by day; null when hidden */
  plan: Map<string, PlannedTile[]> | null;
  /** a day's plan opened */
  onPlanDay: (day: string) => void;
  /** a planned workout dropped on a day, today or later: moved, or copied with Alt (⌥) held */
  onDropPlanned: (id: string, day: string, copy: boolean) => void;
  /** the weeks to come whose load jumps over the weeks before: the rise, by their Monday */
  jumps: Map<string, number>;
  /** the race days of the plans applied, with their plans' names; null when the plan is hidden */
  races: Map<string, string> | null;
}) {
  const [over, setOver] = useState<string | null>(null);
  const now = useToday();
  // The weeks grouped by month (the month shown better, its rows grouped).
  const months = monthsOf(weeks);
  return (
    <section className="card calendar" aria-label={t('Calendar of runs')}>
      <div className="cal-row cal-head" aria-hidden="true">
        <span>{t('Week')}</span>
        {DAY_NAMES.map((d) => <span key={d}>{t(d)}</span>)}
        <span>{t('Total')}</span>
      </div>
      {months.map((m) => (
        <div key={m.month} className="cal-month" data-month={m.month}>
          <div className="cal-month-band">
            <h3>{monthName(`${m.month}-01`)}</h3>
            {m.count > 0 ? (
              <span className="muted tnum">{kmOf(m.distance)} {distanceUnit()} · {duration(m.duration)} · {tn(m.count, '{n} run', '{n} runs')}</span>
            ) : <span className="muted">{t('no runs')}</span>}
            {measures && (() => {
              const n = [...measures.entries()].filter(([d]) => d.slice(0, 7) === m.month).reduce((sum, [, ms]) => sum + ms.length, 0);
              return n > 0 ? <span className="muted tnum">{tn(n, '{n} measurement', '{n} measurements')}</span> : null;
            })()}
            {searching && (() => {
              const n = m.weeks.flatMap((w) => w.days).filter((d) => d.date.slice(0, 7) === m.month).flatMap((d) => d.runs).filter(match).length;
              return <span className={`cal-found ${n ? 'some' : ''}`}>{t('{n} found', { n: number(n) })}</span>;
            })()}
          </div>
          {m.weeks.map((w) => (
            <div key={w.start} className={`cal-row cal-week ${w.current ? 'current' : ''}`} data-week={w.start}>
              <span className="cal-week-name"><b>{t('W{week}', { week: isoWeek(w.start) })}</b><span className="muted">{weekDates(w.start, w.days[6].date)}</span>{w.current && <span className="cal-this-week">{t('This week')}</span>}</span>
              {w.days.map((d) => (
                <div key={d.date} className={`cal-day ${d.date === now ? 'today' : ''} ${d.date.slice(0, 7) !== m.month ? 'other' : ''} ${over === d.date ? 'drop' : ''}`}
                  onDragOver={plan && d.date >= now ? (e) => { if (e.dataTransfer.types.includes(PLANNED_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = e.altKey ? 'copy' : 'move'; setOver(d.date); } } : undefined}
                  onDragLeave={plan && d.date >= now ? () => setOver((o) => (o === d.date ? null : o)) : undefined}
                  onDrop={plan && d.date >= now ? (e) => { const id = e.dataTransfer.getData(PLANNED_TYPE); setOver(null); if (id) { e.preventDefault(); onDropPlanned(id, d.date, e.altKey); } } : undefined}>
                  <div className="cal-day-head">
                    <span className="cal-date">{dayNumber(d.date)}{d.date === now && <span className="cal-today-word"> {t('Today')}</span>}</span>
                    {/* A day gone by takes no new plan: what was planned on it stays, and opens from its tile. */}
                    {plan && d.date >= now && (
                      <button type="button" className="measure-add plan-add-day" aria-label={t('Plan of {day}', { day: shortDate(d.date) })} title={t('Plan a workout')} onClick={() => onPlanDay(d.date)}>
                        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 2.5h9v8h-9zM1.5 5h9M4 1v2.5M8 1v2.5" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" /></svg>
                      </button>
                    )}
                    {measures && d.date <= now && (
                      <button type="button" className="measure-add" aria-label={t('Measurements and note of {day}', { day: shortDate(d.date) })} title={t('Add a measurement or a note')} onClick={() => onDay(d.date)}>
                        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                      </button>
                    )}
                  </div>
                  {races?.has(d.date) && <span className="race-chip" title={races.get(d.date) || undefined}>{t('Race day')}</span>}
                  {(() => {
                    // The plan and the runs told apart at a glance (the runner found them running into one): a planned
                    // workout done is one tile with its run, the plan a strip over the run; one still to come an outline
                    // waiting to be filled; one missed a struck line. A run not planned stands as before.
                    const ps = plan?.get(d.date) ?? [];
                    const joined = new Map(ps.filter((x) => x.run && d.runs.some((r) => r.id === x.run && match(r))).map((x) => [x.run!, x]));
                    const planTile = (x: PlannedTile, strip = false) => (
                      <button key={x.p.id} type="button" draggable className={`plan-tile c-${x.status}${strip ? ' strip' : ''}`} onClick={() => onPlanDay(d.date)}
                        onDragStart={(e) => { e.dataTransfer.setData(PLANNED_TYPE, x.p.id); e.dataTransfer.effectAllowed = 'copyMove'; }}
                        title={`${x.p.workout.name} · ${estimateText(x)} · ${t(COMPLIANCE_WORDS[x.status])}${x.ratio !== null ? ` · ${Math.round(x.ratio * 100)} %` : ''}`}
                        aria-label={t('Planned: {name}, {status}', { name: x.p.workout.name, status: t(COMPLIANCE_WORDS[x.status]) })}>
                        <span className="plan-tile-line">
                          {PLAN_MARKS[x.status] && <span className="plan-mark" aria-hidden="true">{PLAN_MARKS[x.status]}</span>}
                          <span className="plan-tile-name">{x.p.workout.name}</span>
                          {strip && x.ratio !== null && x.status !== 'done' && <span className="plan-ratio tnum">{number(Math.round(x.ratio * 100))} %</span>}
                        </span>
                        {!strip && x.status !== 'missed' && <span className="tnum">{estimateText(x)}</span>}
                        {/* On a phone a day is a finger wide: the plan there is its distance alone, or its time. */}
                        {!strip && x.status !== 'missed' && <span className="plan-tile-short tnum" aria-hidden="true">{x.metres > 0 ? kmOf(x.metres) : duration(x.seconds)}</span>}
                      </button>
                    );
                    const runTile = (r: IndexedRun, planned: boolean) => (
                      <Link key={r.id} href={`/run?id=${r.id}`} className={`run-tile ${fresh.has(r.id) ? 'new' : ''}`} title={[r.title, r.workoutType, r.note].filter(Boolean).join(' · ') || undefined}>
                        <b className="tnum">{kmOf(r.distance)} {distanceUnit()}{fresh.has(r.id) && <span className="new-chip">{t('New')}</span>}</b>
                        <span className="tnum">{duration(r.duration)} · {pace(r.avgSpeed)}</span>
                        {/* Under its plan the plan's name says what it was. */}
                        {!planned && (r.title || r.workoutType) && <span className="run-tile-tag">{r.title ?? r.workoutType}</span>}
                      </Link>
                    );
                    return (
                      <>
                        {ps.filter((x) => !(x.run && joined.has(x.run))).map((x) => planTile(x))}
                        {d.runs.map((r) => {
                          // A run the search did not find: a thin bar, still a way to it.
                          if (!match(r)) return <Link key={r.id} href={`/run?id=${r.id}`} className="run-tile dim" aria-label={t('{km} {unit}, not found by the search', { km: kmOf(r.distance), unit: distanceUnit() })} title={`${kmOf(r.distance)} ${distanceUnit()}`} />;
                          const x = joined.get(r.id);
                          return x ? <div key={r.id} className={`cal-entry c-${x.status}`}>{planTile(x, true)}{runTile(r, true)}</div> : runTile(r, false);
                        })}
                      </>
                    );
                  })()}
                  {videos?.get(d.date)?.map((v) => <VideoChip key={v.id} v={v} />)}
                  {notes?.[d.date] && <NoteChip text={notes[d.date]} onOpen={() => onDay(d.date, NOTE)} />}
                  {measures && (measures.get(d.date) ?? []).map((x) => <MeasureChip key={`${x.kind}:${x.metric ?? ''}`} m={x} catalog={catalog} onOpen={() => onDay(d.date)} />)}
                </div>
              ))}
              <div className="cal-total">
                {(() => {
                  // The week's plan under what was run, as a share of it on a bar (the plan no longer reads as a second
                  // total); a week with nothing run yet shows its plan alone, as the days show theirs, an outline.
                  const ps = plan ? w.days.flatMap((d) => plan.get(d.date) ?? []) : [];
                  const rise = jumps.get(w.start);
                  const jump = plan && rise !== undefined && <span className="load-jump small" title={t('The load jumps {n} % over the mean of the {weeks} weeks before.', { n: Math.round(rise * 100), weeks: LOAD_JUMP_WEEKS })}>{t('Load +{n} %', { n: Math.round(rise * 100) })}</span>;
                  if (!ps.length) return w.count ? null : <span className="muted small">{t('rest')}</span>;
                  const planned = { metres: ps.reduce((a, x) => a + x.metres, 0), seconds: ps.reduce((a, x) => a + x.seconds, 0) };
                  if (!w.count) return (
                    <span className="cal-plan-week">
                      <span className="cal-plan-label">{t('Plan')}</span>
                      <b className="tnum">{planned.metres > 0 ? `${kmOf(planned.metres)} ${distanceUnit()}` : duration(planned.seconds)}</b>
                      <span className="muted tnum">{planned.metres > 0 ? `${duration(planned.seconds)} · ` : ''}{tn(ps.length, '{n} workout', '{n} workouts')}</span>
                      {jump}
                    </span>
                  );
                  const share = planned.metres > 0 ? w.distance / planned.metres : planned.seconds > 0 ? w.duration / planned.seconds : 0;
                  return (
                    <span className="cal-plan-done">
                      <span className="cal-plan-bar" role="img" aria-label={t('{percent} % of the plan', { percent: number(Math.round(share * 100)) })}><i style={{ width: `${Math.min(100, share * 100)}%` }} /></span>
                      <span className="muted tnum">{t('of {plan} planned', { plan: planned.metres > 0 ? `${kmOf(planned.metres)} ${distanceUnit()}` : duration(planned.seconds) })}</span>
                      {jump}
                    </span>
                  );
                })()}
                {w.count > 0 && (
                  <>
                    <b className="tnum">{kmOf(w.distance)} {distanceUnit()}</b>
                    <span className="muted tnum">{duration(w.duration)} · {tn(w.count, '{n} run', '{n} runs')}</span>
                    <span className="muted tnum">{pace(w.distance / w.duration)} {paceUnit()}{w.heartRate ? ` · ${Math.round(w.heartRate)} bpm` : ''}</span>
                    {(() => {
                      // The week's load by the model of Settings; its line held while the loads are read (layout shift 0).
                      const load = w.days.flatMap((d) => d.runs).reduce((sum, r) => sum + (r.load ?? 0), 0);
                      return <span className="muted tnum cal-load">{load > 0 ? `${Math.round(load)} ${loadUnit}` : '\u00a0'}</span>;
                    })()}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

/**
 * The search and the browsing of the runs (the basics of browsing the
 * calendar and searching the workouts): words, a workout type, a distance range, the count found,
 * and on the calendar a month to go to and today.
 */
/**
 * A bound of the distance (typing a distance did not work well): the text as typed is kept, a dot or a comma
 * for the decimals ("10.5", "10,5"), so "10." or "10," does not lose its mark nor empty the field; the filter takes the number
 * once it is one, none while the field is empty. A change from outside (Clear, a link) writes the field anew.
 */
function DistanceInput({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: number | null; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const parse = (x: string): number | null | undefined => {
    const v = x.trim().replace(',', '.');
    if (v === '') return null;
    return /^\d*\.?\d*$/.test(v) && v !== '.' ? Number(v) : undefined;
  };
  useEffect(() => { if (parse(text) !== value) setText(value === null ? '' : String(value)); }, [value]);
  const bad = parse(text) === undefined;
  return (
    <input type="text" inputMode="decimal" aria-label={label} placeholder={placeholder} value={text} aria-invalid={bad || undefined}
      onChange={(e) => { setText(e.target.value); const v = parse(e.target.value); if (v !== undefined) onChange(v); }} />
  );
}

/** A kind of tag as the runs' filter offers it: its id, its name, the values some run carries, the most carried first. */
interface FilterKind { id: string; name: string; values: string[] }

function RunsToolbar({ search, onSearch, found, total, kinds, months }: { search: RunSearch; onSearch: (s: RunSearch) => void; found: number; total: number; kinds: FilterKind[]; months: string[] }) {
  const set = (patch: Partial<RunSearch>) => onSearch({ ...search, ...patch });
  // The bar stays at the top while the calendar scrolls, as the runner
  // asked; its height tells the calendar's sticky heads where to stay, under it.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    const page = el?.parentElement;
    if (!el || !page) return;
    const ro = new ResizeObserver(() => page.style.setProperty('--runs-bar', `${Math.round(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const goTo = (month: string) => document.querySelector(`.cal-month[data-month="${month}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const today = () => document.querySelector('.cal-week.current')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return (
    // What narrows the runs at the left, what was found and where the calendar goes at the right (the filter bar of Runs reworked
    // for its UX): the words with their icon, a tag, the distance named as one group, the tags chosen
    // as chips; then the count with Clear, and the calendar's month and Today apart, as they move and do not filter.
    <div ref={bar} className="runs-toolbar card" role="search" aria-label={t('Search runs')}>
      <div className="runs-filters">
        <label className="runs-search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input className="runs-q" type="search" aria-label={t('Search words')} placeholder={t('Search title, note, tag, shoes, date…')} value={search.text} onChange={(e) => set({ text: e.target.value })} />
        </label>
        {/* Any tag, of any kind (the runs filtered by tags too): picked from one list grouped by kind, each
            a chip of the filter, all of them asked at once; a second value of a kind takes the first's place (a run has one). */}
        <select className="runs-tag-select" aria-label={t('Filter by tag')} value="" onChange={(e) => {
          const v = e.target.value;
          const i = v.indexOf(':');
          if (i > 0) set({ tags: [...search.tags.filter(([k]) => k !== v.slice(0, i)), [v.slice(0, i), v.slice(i + 1)]] });
        }}>
          <option value="">{t('+ Tag')}</option>
          {kinds.filter((k) => k.values.length).map((k) => (
            <optgroup key={k.id} label={k.name}>
              {k.values.map((v) => <option key={v} value={`${k.id}:${v}`} disabled={search.tags.some(([kk, vv]) => kk === k.id && vv === v)}>{v}</option>)}
            </optgroup>
          ))}
        </select>
        <span className={`runs-km${search.minKm !== null || search.maxKm !== null ? ' on' : ''}`} role="group" aria-label={t('Distance')}>
          <span className="runs-km-label">{t('Distance')}</span>
          <DistanceInput label={t('From {unit}', { unit: distanceUnit() })} placeholder={t('min')} value={search.minKm} onChange={(minKm) => set({ minKm })} />
          <span className="muted">–</span>
          <DistanceInput label={t('To {unit}', { unit: distanceUnit() })} placeholder={t('max')} value={search.maxKm} onChange={(maxKm) => set({ maxKm })} />
          <span className="muted small">{distanceUnit()}</span>
        </span>
        {search.tags.map(([k, v]) => {
          const name = kinds.find((x) => x.id === k)?.name ?? k;
          return (
            <button key={`${k}:${v}`} type="button" className="runs-tag-chip" aria-label={t('Remove the filter {name}: {value}', { name, value: v })} title={t('Remove')} onClick={() => set({ tags: search.tags.filter(([kk, vv]) => kk !== k || vv !== v) })}>
              <span className="muted">{name}:</span> {v} <span aria-hidden="true">×</span>
            </button>
          );
        })}
      </div>
      <div className="runs-meta">
        <span className={`runs-found tnum${isSearching(search) ? ' on' : ''}`} aria-live="polite">{isSearching(search) ? tn(total, '{found} of {n} run', '{found} of {n} runs', { found: number(found) }) : tn(total, '{n} run', '{n} runs')}</span>
        {isSearching(search) && <button type="button" className="btn sm" onClick={() => onSearch(NO_SEARCH)}>{t('Clear')}</button>}
        {months.length > 0 && (
          <span className="runs-nav">
            <select aria-label={t('Go to month')} value="" onChange={(e) => e.target.value && goTo(e.target.value)}>
              <option value="">{t('Go to month…')}</option>
              {months.map((m) => <option key={m} value={m}>{monthName(`${m}-01`)}</option>)}
            </select>
            <button type="button" className="btn sm" onClick={today}>{t('Today')}</button>
          </span>
        )}
      </div>
    </div>
  );
}
