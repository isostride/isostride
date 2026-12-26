'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ChartKindSwitch, CollapseButton, FullScreenIcon, MIN_SPAN, RouteMap, RunChart, RunDistribution, RunLaps, RunRelation, clampDomain, exactDomain, clock, useTouch, distanceMap, mergeParams, rollingMean, smoothSpan, viewFromParams, viewToParams, SCREEN_LEAVE, type Domain, type MapCamera, type RunLine, type RunView, backTarget, previousPage, runStartOf, eager, useDataVersion } from '@/components';
import { readChartSettings, runInWorker, useChartSettings, useLocale, useOpenFolder } from '@/lib/client';
import { distanceUnit, elevationText, msg, number, paceUnit, signOf, t, tn, toElevation } from '@isostride/core/i18n';
import { readGear, readRunTags, saveRunTag, type Gear, type RunTag, type RunTagsFile } from '@isostride/core/gear';
import { PATHS, readJson, readRunFile, markRunsSeen } from '@isostride/core/fs';
import type { RunFile, RunsIndex } from '@isostride/core/kernel';
import type { FootpodFile, PodBasis, PodRun } from '@isostride/core/footpod';
import { END_SECONDS, UNEVEN_PACE, asRule, lapAt, levelledRun, keptStretches, secondsOf, selectedLaps, selectedPairs, selectedSeconds, selectionOf, windowSeriesOf, type ValueRange, type ValueRanges, readDefinitions, reasonText, shownName, zoneShares, type BlockInstance, type Rule } from '@isostride/core/blocks';
import { date, duration, km, pace, time } from '@isostride/core/format';
import { DEFAULT_RUN_FIGURES, LOAD_MODELS, RUN_FIGURES, SCREENS_CHANGED, readScreens, readSettings, valuesAtOf, zoneOf, zoneTint, type RunFigure } from '@isostride/core/settings';
import { runMetric, runMetricsOf, slotsFor, type WindowKey } from './metrics';
import type { PlannedRun } from '@isostride/core/planner';

/** Pin to the Dashboard, in the board's corner: loaded after the screen, as the budget wants. */
const PinButton = eager(() => import('../dashboard/PinButton').then((m) => m.PinButton));
/** The editor of the run's tags: loaded when it opens. */
const TagEditor = eager(() => import('./TagEditor').then((m) => m.TagEditor));
/** Compare with the previous run of a workout's layout: loaded after the screen. */
const BalanceDialog = eager(() => import('./BalanceCard').then((m) => m.BalanceDialog));
/** The foot pod's error against the pace in the run: loaded when it opens. */
const PodRunDialog = eager(() => import('./PodRunDialog').then((m) => m.PodRunDialog));
const WorkoutLink = eager(() => import('./WorkoutLink').then((m) => m.WorkoutLink));
const SaveAsWorkout = eager(() => import('./WorkoutLink').then((m) => m.SaveAsWorkout));
/** The map made large, coloured by a metric: loaded when it opens. */
const RouteExpanded = eager(() => import('./RouteExpanded').then((m) => m.RouteExpanded));

/** The metrics shown, at most 4: a slot each, the slot giving the colour, so a metric keeps its colour while shown. */
const SLOTS_KEY = 'strideprism.runChart';
const SLOT_COUNT = 4;
/** The videos of the run among its actions; the rest at a click. */
const FIRST_VIDEOS = 3;
const DEFAULT_SLOTS: (WindowKey | null)[] = ['speed', 'heartRate', 'cadence', 'groundContactTime'];
/** A metric's key in a link or a saved view: any metric's (ADR "Metrics from the file"); a run without it shows none. */
const KEYS = { has: (k: string) => /^[A-Za-z][\w.]*$/.test(k) };
/** The least and the most height of the chart's plot, px. */
const MIN_CHART = 180;
// High enough for a large screen to be filled to its bottom (at 560 px a tall window kept a grey strip under the
// statistics, which the runner noticed).
const MAX_CHART = 1600;
/** A screen lower than this, px, is a phone on its side: the full-screen chart keeps the plot and its laps only. */
const FULL_LOW = 520;

/** The key of a run's remembered view in the browser. */
const viewKey = (id: string) => `strideprism.runView.${id}`; // i18n-ignore
/** The key of the view a run was left with before its link was written: the link it was left at, and the view. */
const leftKey = (id: string) => `strideprism.runViewLeft.${id}`; // i18n-ignore

/**
 * The browser's own key of the history entry shown (the Navigation API of the Chromium browsers the
 * app runs in): the view a run was left with belongs to its entry, so going back to it finds the view,
 * and opening the run anew (a new entry) does not. Null without the API.
 */
const entryKey = (): string | null => (window as unknown as { navigation?: { currentEntry?: { key?: string } } }).navigation?.currentEntry?.key ?? null;

/** The last choices made on any run: the base of a run opened with nothing in its link nor memory. */
function lastChoices(): RunView {
  const v: RunView = { range: null, slots: DEFAULT_SLOTS, focus: null, layout: 'bands', axis: 'time', smooth: true, blocks: false, map: null };
  try {
    const saved = JSON.parse(localStorage.getItem(SLOTS_KEY) ?? 'null');
    if (Array.isArray(saved) && saved.length === SLOT_COUNT && saved.every((k) => k === null || KEYS.has(k))) v.slots = saved;
    Object.assign(v, readChartSettings());
  } catch { /* the defaults */ }
  return v;
}

/**
 * Clear selection as an icon, beside the full screen's and drawn as it is (the runner wanted the button that appears made an
 * icon, left of full screen): two handles, as an editor of video marks a cut (two vertical bars with something between, as the
 * runner pictured it), and between them the arrows out to the whole run; large enough to be read at once (it was too small).
 */
function ClearSelectionIcon() {
  return (
    // A little wider than tall, as the runner asked.
    <svg width="26" height="20" viewBox="0 0 31 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 3.5v17M27.5 3.5v17" strokeWidth="2.2" />
      <path d="M8 12h15M11.5 8.5 8 12l3.5 3.5M19.5 8.5 23 12l-3.5 3.5" strokeWidth="2" />
    </svg>
  );
}

/** The icon of an action of the run: a stroked glyph on a 24-unit grid, its paths parted by |. */
function ActionIcon({ d }: { d: string }) {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d.split('|').map((q, k) => <path key={k} d={q} />)}</svg>;
}

export default function RunPageWrapper() {
  return (
    <Suspense>
      <RunOf />
    </Suspense>
  );
}

/** One page per run: opening another run starts from its own view. */
function RunOf() {
  const id = useSearchParams().get('id') ?? '';
  return <RunPage key={id} />;
}

/** Run: metrics over time on 10 s windows, the route, laps and quality-flagged windows. */
function RunPage() {
  const lang = useLocale();
  const params = useSearchParams();
  const id = params.get('id') ?? '';
  const { folder, handle } = useOpenFolder();
  const touch = useTouch();
  // A run opened is no longer new (requirement "New runs marked new").
  useEffect(() => { if (id) markRunsSeen(folder, [id]).catch(() => undefined); }, [folder, id]);
  // The back link (requirement "Back to the previous screen"): what was shown before the run, as the back
  // arrow goes, from the browser's history; without its Navigation API, the screen the tab remembers.
  const [back, setBack] = useState<{ href: string; label: string; run?: string | null; steps: number }>({ href: '/', label: msg('Log'), steps: 0 });
  useEffect(() => {
    const nav = (window as unknown as { navigation?: { currentEntry: { index: number } | null; entries: () => { url: string | null }[] } }).navigation;
    const path = (u: string | null) => { if (!u) return ''; const a = new URL(u); return a.origin === location.origin ? a.pathname + a.search : ''; };
    const prev = nav?.currentEntry ? previousPage(nav.entries().map((e) => path(e.url)), nav.currentEntry.index) : null;
    if (prev || nav) { setBack(prev ?? { href: '/', label: msg('Log'), steps: 0 }); return; }
    const kept = backTarget(window.sessionStorage);
    setBack({ href: kept.href, label: kept.label, steps: kept.viaHistory ? 1 : 0 });
  }, [id]);
  const goBack = (e: MouseEvent) => { if (back.steps && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); history.go(-back.steps); } };
  const backName = back.run !== undefined ? (runStartOf(back.run ?? null) ? t('Run of {date}', { date: date(runStartOf(back.run ?? null)!) }) : t('Run')) : t(back.label);
  const [run, setRun] = useState<RunFile | null | undefined>(undefined);
  const [title, setTitle] = useState<string | null>(null);
  /** the run's workout type, technique cue and note, as the index holds them */
  const [tagged, setTagged] = useState<{ workoutType: string | null; techniqueCue: string | null; tags: string[]; note: string | null }>({ workoutType: null, techniqueCue: null, tags: [], note: null });
  /** what the run's pace and distance come from (requirement "Speed source of a run"): its foot pod, as judged, or the watch */
  const [source, setSource] = useState<{ pod: string | null; basis: PodBasis; error: number | null } | null>(null);
  /** what the run's straight stretches say of its foot pod (derived/footpod.json), and whether its window is open */
  const [podRun, setPodRun] = useState<PodRun | null>(null);
  const [podOpen, setPodOpen] = useState(false);
  /** the tags and the gear, read when the editor of the run's tags opens */
  const [tagEdit, setTagEdit] = useState<{ file: RunTagsFile; gear: Gear[] } | null>(null);
  /** read again after the run's tags are saved */
  const [tagsSaved, setTagsSaved] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  /** the efforts of segments in this run, each with its segment's saved name and rule (its name shown in the language in use) */
  const [found, setFound] = useState<(BlockInstance & { saved: string; rule: Rule | null })[]>([]);
  const blocks = useMemo(() => found.map((b) => ({ ...b, name: b.rule ? shownName(b.saved, b.rule) : b.saved })), [found, lang]);
  /** the zones of the metrics, from the settings */
  const [zones, setZones] = useState<Record<string, number[]>>({});
  // The run's load by the model of Settings, and the form that morning (requirement "Load model chosen in Settings").
  // The D′ balance of the run, in a dialog (requirement "D′ balance of a run").
  const [balanceOpen, setBalanceOpen] = useState(false);
  const [effort, setEffort] = useState<{ load: number; estimated: boolean; unit: string; model: string; form: number } | null>(null);
  // The figures of the statistics, as set in Settings, Screens (a Run category there where the runner configures what
  // is shown); read again when they are saved there.
  const [figureKeys, setFigureKeys] = useState<RunFigure[]>(DEFAULT_RUN_FIGURES);
  useEffect(() => {
    const read = () => { readScreens(folder).then((s) => setFigureKeys(s.run)).catch(() => undefined); };
    read();
    window.addEventListener(SCREENS_CHANGED, read);
    return () => window.removeEventListener(SCREENS_CHANGED, read);
  }, [folder]);
  // The view the page opens with (everything encoded in the URL, as the runner asked): the link's, then the
  // run's memory, then the last choices made on any run. A run opened afresh, its link naming nothing
  // but the run (from the list, the calendar, the palette), starts clean: no selection, zoom, scale or
  // map from before (opening a run clears the parameters left from before, the selection first);
  // the metrics shown and the chart's settings are the last chosen. A link with a view (a reload, the
  // history, a link from Compare) opens as it says.
  const [start] = useState<RunView>(() => {
    let memory: URLSearchParams | null = null;
    let link = new URLSearchParams(params.toString());
    const afresh = [...link.keys()].every((k) => k === 'id');
    try {
      const m = afresh ? null : localStorage.getItem(viewKey(id));
      if (m) memory = new URLSearchParams(m);
      // Back at the very link the run was left at, before its last change reached it: that change wins;
      // never for a run opened afresh (its link naming only the run), which starts clean.
      // The entry of the history it was left in, when the browser tells it; else its link, not for a run opened afresh.
      const left = JSON.parse(localStorage.getItem(leftKey(id)) ?? 'null') as { link: string; entry?: string | null; view: string } | null;
      localStorage.removeItem(leftKey(id));
      const same = left && (left.entry ? left.entry === entryKey() : !afresh && left.link === params.toString());
      if (left && same) link = new URLSearchParams(left.view);
    } catch { /* none */ }
    return viewFromParams(mergeParams(link, memory), lastChoices(), KEYS);
  });
  /** The metrics chosen, here or on the run seen last; of a run that has none of them its usual ones are drawn, and the choice stays. */
  const [chosen, setSlots] = useState<(WindowKey | null)[]>(start.slots as (WindowKey | null)[]);
  const slots = useMemo(() => (run ? slotsFor(run, chosen, DEFAULT_SLOTS) : chosen), [run, chosen]);
  const [focus, setFocus] = useState<string | null>(start.focus);
  /**
   * The range of time drawn, which is also the selection (the two merged): the statistics, the marks,
   * the trend and the blocks work on it; null: the whole run. A stretch named in the link (a
   * segment opened from Analysis) opens as it.
   */
  const [zoom, setZoom] = useState<Domain | null>(start.range);
  /**
   * The selection by values (a new kind of selection on the Run screen, cut on the y axis rather than x by horizontal lines
   * moved up and down on each chart): each metric's range kept, set by the two lines of its band; every range at once (they
   * all apply together), within the range shown; in the link.
   */
  // Only the ranges of metrics the chart shows: one of a metric not drawn (a link of before) is not taken.
  /**
   * How the chart shows the run (the runner asked for other kinds of chart: a distribution, and one metric against
   * another): over time or distance, each metric's distribution, or one against another; in the link.
   */
  const [chartKind, setChartKind] = useState<NonNullable<RunView['chart']>>(start.chart ?? { kind: 'time' });
  const [values, setValues] = useState<ValueRanges>(() => Object.fromEntries(Object.entries(start.values ?? {}).filter(([k]) => (start.slots as (string | null)[]).includes(k))));
  /** A metric's ranges set (none, or none with a bound: taken off). */
  const setRange = (key: string, list: ValueRange[]) => setValues((v) => {
    const next = { ...v };
    const kept = list.filter((r) => r.min !== null || r.max !== null);
    if (!kept.length) delete next[key]; else next[key] = kept;
    return next;
  });
  const selection = zoom ? { from: zoom[0], to: zoom[1] } : null;
  /** the range shown was set by moving the map by hand: the map is not fitted back to it */
  const [mapLed, setMapLed] = useState(start.map !== null);
  /** the camera of the map moved by hand, for the link */
  const [mapCam, setMapCam] = useState<MapCamera | null>(start.map);
  // How the chart draws, from Settings, Charts (the chart's settings moved there, as the runner asked):
  // each line in its own band (the default) or all over the whole height; smoothed by a rolling mean
  // that follows the zoom (the default) or the raw windows; the x axis by time (the default) or by
  // distance; the kept blocks drawn on it (off by default, being hard to read) or only the one
  // pointed at in the list. The link records them; Settings decide them.
  const [chartSettings] = useChartSettings();
  const { layout, axis, smooth, blocks: showBlocks } = chartSettings;
  /** a statistic pointed at in the table, lit on the chart */
  const [hot, setHot] = useState<{ key: string; stat: 'min' | 'avg' | 'max' } | null>(null);
  /** the map made large, its route coloured by a metric (requirement "Route coloured by a metric") */
  const [bigMap, setBigMap] = useState(false);
  const [pointed, setPointed] = useState<string | null>(null);
  /** The side's panels as an accordion, as the runner asked: one open at a time, the laps first. */
  const [sidePanel, setSidePanel] = useState<'laps' | 'segments'>('laps');
  // The chart takes the height the rest of the screen leaves it, so the screen needs no scrolling:
  // the room left under the page (or missing) is given to (or taken from) the chart.
  const [chartHeight, setChartHeight] = useState(240);
  const pageRef = useRef<HTMLDivElement>(null);
  // The chart on the whole screen (on a phone it looked poor, so the runner asked for the charts landscape or full
  // screen): the chart's own column made the screen, and on a phone the screen
  // turned on its side where the browser can (Chrome on Android, once full screen). Where it cannot go full
  // screen (an iPhone), the column covers the page and the runner turns the phone. `fullHeight`: the plot's height there.
  const chartCol = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [fullHeight, setFullHeight] = useState(240);
  /**
   * The whole height under the bar the distribution and the relation take on the whole screen (the runner's screenshot of the
   * distribution short of the screen's bottom): they have no strips of laps and of the whole run under them, as the chart over
   * the run has, so they are given all the room left above the statistics.
   */
  const [fullRoom, setFullRoom] = useState(400);
  const kindNow = useRef(chartKind.kind);
  kindNow.current = chartKind.kind;
  const openFull = () => {
    setFull(true);
    const lock = () => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> } | undefined)?.lock?.('landscape').catch(() => undefined);
    chartCol.current?.requestFullscreen?.().then(lock).catch(() => undefined);
  };
  const closeFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    setFull(false);
  };
  useEffect(() => {
    if (!full) return;
    // The plot takes what the screen leaves under the bar; a low screen (a phone on its side) drops the legend and the strip of the whole run (the stylesheet).
    // The statistics under it take their room too, as tall as they are drawn (none on a phone on its side, which keeps the plot alone).
    const statsHeight = () => chartCol.current?.querySelector<HTMLElement>('.chart-full-stats')?.offsetHeight ?? 0;
    const fit = () => {
      const wrap = chartCol.current?.querySelector<HTMLElement>('.run-chart-wrap');
      const box = wrap?.getBoundingClientRect();
      const room = Math.max(140, Math.floor(innerHeight - (box?.top ?? 60) - statsHeight() - 18));
      setFullRoom(room);
      // The chart over the run to the same bottom as the other kinds, so the statistics under it stand where theirs do (the
      // strip at its bottom stood higher than in the others): its plot grown by what its strips leave short.
      if (innerHeight < FULL_LOW) setFullHeight(Math.max(140, innerHeight - 128));
      else if (box && kindNow.current === 'time') setFullHeight((h) => Math.max(140, h + room - Math.round(box.height)));
      else setFullHeight(Math.max(140, innerHeight - 236 - statsHeight()));
    };
    const strip = new ResizeObserver(fit);
    const left = () => { if (!document.fullscreenElement) setFull(false); };
    // Escape closes it; Tab stays inside it (the page behind is covered, or not shown at all in full screen).
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFull(false);
      const col = chartCol.current;
      if (e.key !== 'Tab' || !col) return;
      const stops = [...col.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])')].filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null);
      if (!stops.length) return;
      const [first, last] = [stops[0], stops[stops.length - 1]];
      const inside = col.contains(document.activeElement);
      if (e.shiftKey && (!inside || document.activeElement === first)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (!inside || document.activeElement === last)) { e.preventDefault(); first.focus(); }
    };
    fit();
    // The statistics drawn after the screen opened (a frame later), and taller or shorter as the selection changes.
    // The chart's own box too: another kind shown, or its strips drawn, measured again.
    requestAnimationFrame(() => {
      const el = chartCol.current?.querySelector('.chart-full-stats'); if (el) strip.observe(el);
      const wrap = chartCol.current?.querySelector('.run-chart-wrap'); if (wrap) strip.observe(wrap);
      fit();
    });
    addEventListener('resize', fit);
    document.addEventListener('fullscreenchange', left);
    document.addEventListener('keydown', esc);
    document.documentElement.classList.add('chart-full-open');
    return () => {
      strip.disconnect();
      removeEventListener('resize', fit);
      document.removeEventListener('fullscreenchange', left);
      document.removeEventListener('keydown', esc);
      document.documentElement.classList.remove('chart-full-open');
      try { screen.orientation?.unlock?.(); } catch { /* not locked */ }
      if (document.fullscreenElement && document.fullscreenElement === chartCol.current) void document.exitFullscreen().catch(() => undefined);
      // Back on the button that opened it, once it is drawn again.
      requestAnimationFrame(() => chartCol.current?.querySelector<HTMLElement>('.chart-expand')?.focus());
    };
  }, [full]);
  useEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    const fit = () => setChartHeight((h) => {
      const slack = innerHeight - (el.getBoundingClientRect().bottom + scrollY);
      const next = Math.max(MIN_CHART, Math.min(MAX_CHART, Math.round(h + slack)));
      return Math.abs(next - h) < 2 ? h : next;
    });
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    addEventListener('resize', fit);
    return () => { ro.disconnect(); removeEventListener('resize', fit); };
  }, [run]);
  // Every change of the view goes into the link (replaced, no new history entry), the run's memory and
  // the last choices; a quarter of a second after the last one, as a wheel makes many in a row.
  // The view not yet written when the screen is left (within that quarter of a second) goes into the
  // run's memory as it closes, so coming back finds it (the link of the page left cannot change then).
  const unsaved = useRef<string | null>(null);
  /** the query of the link as last written (or as opened) */
  const written = useRef(params.toString());
  /** the history entry the run is shown in, read as it opens (at its close the browser is in the next one) */
  const entry = useRef<string | null>(null);
  useEffect(() => { entry.current = entryKey(); }, []);
  // A link to another screen clicked, or another screen chosen in the search: the link of this one is no longer written (the router, still loading
  // the next screen, would take that write for a return here and stay); the view goes into the run's
  // memory as the screen closes.
  const leaving = useRef(false);
  useEffect(() => {
    const click = (e: globalThis.MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (a && !a.target && new URL(a.href, location.href).pathname !== location.pathname) leaving.current = true;
    };
    document.addEventListener('click', click, true);
    // Left from the search (⌘K): the same.
    const leave = () => { leaving.current = true; };
    window.addEventListener(SCREEN_LEAVE, leave);
    return () => { document.removeEventListener('click', click, true); window.removeEventListener(SCREEN_LEAVE, leave); };
  }, []);
  useEffect(() => {
    const view: RunView = { range: zoom, slots, focus, layout, axis, smooth, blocks: showBlocks, map: mapLed ? mapCam : null, values, chart: chartKind };
    const query = viewToParams(id, view).toString();
    unsaved.current = query;
    const timer = setTimeout(() => {
      if (leaving.current) return;
      unsaved.current = null;
      if (location.search !== `?${query}`) window.history.replaceState(null, '', `${location.pathname}?${query}`);
      written.current = query;
      try {
        // The view is in the link now: a view left behind before (a remount, as React's strict mode makes one while developing,
        // left its first view there) no longer stands for where the screen was, and a reload opened it (a reload lost
        // the position and jumped to the laps' end).
        localStorage.removeItem(leftKey(id));
        localStorage.setItem(viewKey(id), query);
        localStorage.setItem(SLOTS_KEY, JSON.stringify(chosen));
      } catch { /* not kept */ }
    }, 250);
    return () => clearTimeout(timer);
  }, [id, zoom, slots, chosen, focus, layout, axis, smooth, showBlocks, mapLed, mapCam, values, chartKind]);
  useEffect(() => () => {
    if (!unsaved.current) return;
    try {
      localStorage.setItem(viewKey(id), unsaved.current);
      localStorage.setItem(leftKey(id), JSON.stringify({ link: written.current, entry: entry.current, view: unsaved.current }));
    } catch { /* not kept */ }
  }, [id]);

  // The planned workout the run was done as, its laps named by its steps (app/run/planned: its script apart, as the budget wants).
  const [planned, setPlanned] = useState<PlannedRun | null>(null);
  /** Raised when the run may hold more than it did: the values of its video just written into it. */
  const version = useDataVersion();
  /** Its videos analysed on the Motion screen, the way there. */
  const [videos, setVideos] = useState<{ id: string; name: string }[]>([]);
  const [allVideos, setAllVideos] = useState(false);
  useEffect(() => {
    // The run shown with what depends on it and would move the screen if it came after it (the runner's screens hold still): the
    // planned workout of its laps and the scripts of the buttons of a workout, read beside it.
    let live = true;
    (async () => {
      const f = await readRunFile(folder, id);
      const r = f && levelledRun(f);
      const p = r ? await Promise.all([import('@isostride/core/planner'), readSettings(folder), readJson<RunsIndex>(folder, PATHS.runsIndex), WorkoutLink.preload(), SaveAsWorkout.preload()])
        .then(([m, s, idx]) => m.plannedRun(folder, r, idx, s)).catch(() => null) : null;
      // The calculations of Motion's part are loaded only where there is a video
      const v = r && (await folder.list(PATHS.motion)).length ? await import('@isostride/core/motion')
        .then((m) => m.videosOfRun({ folder, handle }, id)).catch(() => []) : [];
      if (live) { setPlanned(p); setVideos(v); setRun(r); }
    })().catch(() => { if (live) setRun(null); });
    Promise.all([readSettings(folder), readJson<RunsIndex>(folder, PATHS.runsIndex), readJson<FootpodFile>(folder, PATHS.footpod)]).then(([s, idx, pods]) => {
      const row = idx?.runs.find((r) => r.id === id);
      const mine = pods?.runs.find((r) => r.id === id) ?? null;
      const judged = mine?.judged;
      setPodRun(mine);
      setSource(row ? { pod: row.footPod ?? null, basis: judged?.basis ?? (row.footPod ? 'none' : 'watch'), error: judged?.error ?? null } : null);
      // The zones that applied on the run's day (core/settings/measurements), not those of today.
      setZones(row ? valuesAtOf(s)(row.startTime).zones : s.zones);
      setTitle(row?.title ?? null);
      setTagged({ workoutType: row?.workoutType ?? null, techniqueCue: row?.techniqueCue ?? null, tags: Object.values(row?.tags ?? {}), note: row?.note ?? null });
      const model = LOAD_MODELS.find((m) => m.key === s.performance.load)!;
      setEffort(row && row.load !== null && row.load !== undefined ? { load: row.load, estimated: !!row.loadEstimated, unit: model.unit, model: model.name, form: row.form ?? 0 } : null);
    }).catch(() => setZones({}));
    (async () => {
      const defs = new Map((await readDefinitions(folder)).map((d) => [d.id, d]));
      const all = (await readJson<{ instances: BlockInstance[] }>(folder, PATHS.blockInstances))?.instances ?? [];
      setFound(all.filter((i) => i.runId === id).map((i) => {
        const d = defs.get(i.definitionId);
        return { ...i, saved: d?.name ?? i.definitionId, rule: d ? asRule(d.params, d.tolerances) : null };
      }).sort((a, b) => a.start - b.start));
    })();
    return () => { live = false; };
  }, [folder, handle, id, tagsSaved, version]);
  // The run's tags edited here as on the Runs list: saved, the context recomputed, the screen read again.
  const editTags = async () => setTagEdit({ file: await readRunTags(folder), gear: await readGear(folder) });
  const saveTags = async (tag: RunTag) => {
    if (!tagEdit) return;
    await saveRunTag(folder, id, tag);
    await runInWorker('context', handle);
    setTagEdit(null);
    setTagsSaved((n) => n + 1);
  };

  const view = useMemo(() => {
    if (!run) return null;
    const w = run.windows;
    const WINDOW_SECONDS = w.start.length > 1 ? w.start[1] - w.start[0] : 10;
    // The chart second by second; the large map's colours by the 10 s windows.
    const wx = w.start.map((s) => s + WINDOW_SECONDS / 2);
    const seconds = secondsOf(run);
    const { x, series } = seconds;
    const flagged: { from: number; to: number }[] = [];
    w.start.forEach((s, i) => {
      if (w.flags.stopped[i] || w.flags.grade[i] || w.flags.missingSignal[i]) flagged.push({ from: s, to: s + WINDOW_SECONDS });
    });
    const laps = run.laps.map((l, i) => ({ from: l.start, to: l.end, label: t('Lap {n} · {km} {unit} · {time}', { n: i + 1, km: km(l.distance), unit: distanceUnit(), time: duration(l.duration) }), short: t('Lap {n} · {km} {unit}', { n: i + 1, km: km(l.distance), unit: distanceUnit() }) }));
    const wseries = windowSeriesOf(run);
    // The run's length: to its last record.
    const last = run.samples.t.length ? run.samples.t[run.samples.t.length - 1] : 0;
    const total = last > 0 ? last : w.start.length ? w.start[w.start.length - 1] + WINDOW_SECONDS : 1;
    const dmap = distanceMap(run.samples.t, run.samples.distance);
    return { w, seconds, x, wx, total, dmap, flagged, laps, series, wseries };
    // The laps' names follow the language.
  }, [run, lang]);

  // The statistics of the selection, the range shown; with none, of the whole run.
  const stats = useMemo(() => {
    if (!run || !view) return null;
    const [from, to] = zoom ?? [0, view.total];
    const s = selectionOf(run, view.seconds, from, to, values);
    return { ...s, what: zoom || s.keep ? msg('Selection') : msg('Whole run') };
  }, [run, view, zoom, values]);
  /** Each metric's values second by second over the selection only, for its distribution. */
  const distValues = useMemo(() => {
    if (!view || !stats || chartKind.kind !== 'dist') return {};
    return selectedSeconds(view.seconds, stats);
  }, [view, stats, chartKind.kind]);
  /** The two metrics of the relation, their 10 s windows over the selection only, both with a value. */
  // The two metrics shown first on the chart, taken by the x-y chart by themselves: the first on y, the second on x, or the
  // other way when swapped (a swap the only choice, as the runner asked); none with fewer than two.
  const relAxes = useMemo((): { x: string | null; y: string | null } => {
    const has2 = (k: string) => !!view?.wseries[k]?.some((v) => v !== null);
    const [a, b] = slots.filter((k): k is string => k !== null && has2(k));
    if (!a || !b) return { x: null, y: null };
    return chartKind.x === a && chartKind.y === b ? { x: a, y: b } : { x: b, y: a };
  }, [view, chartKind, slots]);
  const relPoints = useMemo(() => {
    if (!run || !view || !stats || chartKind.kind !== 'rel') return [];
    return relAxes.x && relAxes.y ? selectedPairs(run, view.wseries, stats, relAxes.x, relAxes.y) : [];
  }, [run, view, stats, chartKind.kind, relAxes]);
  /** the stretches the ranges of values keep, lit on the chart */
  const kept = useMemo(() => (run && stats?.keep ? keptStretches(run, stats.keep) : []), [run, stats]);


  // The run's metrics and the chart's lines, computed again only when what they show changes: not on
  // each move of the pointer over the chart (the cursor), which draws the page again.
  const metricsOfRun = useMemo(() => (run ? runMetricsOf(run) : []), [run, lang]);
  const shownSpan = view ? (zoom ? zoom[1] - zoom[0] : view.total) : 0;
  const span = smooth ? smoothSpan(shownSpan) : 0;
  const lines = useMemo<RunLine[]>(() => {
    if (!view) return [];
    return slots.flatMap((k, i) => {
      const m = metricsOfRun.find((x) => x.key === k);
      return m && view.series[m.key]?.some((v) => v !== null) ? [{ key: m.key, title: m.title, short: m.short, unit: m.unit, y: rollingMean(view.x, view.series[m.key], span), color: `var(--series-${i + 1})`, format: m.format, tick: m.tick, minSpan: m.minSpan, invert: m.invert, steps: m.steps, zones: zones[m.key] }] : [];
    });
  }, [view, slots, span, zones, metricsOfRun]);
  /**
   * Lap by lap (the runner missed a way to compare a run's laps, and chose this option): each metric's average in each lap, as a
   * selected lap's statistics give it, and which laps are the work (the faster group) and which the rest between. Of the selection,
   * as the other kinds (this chart once ignored the selection): its laps only, one it cuts by the part in it, and
   * the windows the ranges of values keep; the work told from the whole run's laps, so that a selection of the reps keeps them work.
   */
  const lapsChart = useMemo(() => {
    if (!run || !stats || chartKind.kind !== 'laps') return null;
    const shown = selectedLaps(run, stats, lines.map((l) => l.key), { end: chartKind.end, cut: !!zoom });
    return {
      laps: shown.map((l) => l.lap),
      part: shown.map((l) => l.part),
      values: lines.map((_, k) => shown.map((l) => l.values[k])),
      work: shown.map((l) => l.work),
      recovery: shown.map((l) => l.recovery),
    };
  }, [run, stats, zoom, chartKind.kind, chartKind.end, lines]);
  const mapMetrics = useMemo(() => (bigMap && view ? metricsOfRun.filter((m) => view.series[m.key]?.some((v) => v !== null)).map((m) => ({ key: m.key, title: m.title, format: m.format, invert: m.invert, values: rollingMean(view.wx, view.wseries[m.key], 30), zones: zones[m.key] })) : []), [bigMap, view, metricsOfRun, zones]);

  if (run === undefined) return <div className="page muted">{t('Loading…')}</div>;
  if (!run || !view) return <div className="page">{t('Run not found.')} <Link href={back.href} onClick={goBack} className="muted">← {backName}</Link></div>;
  const { x, laps, series, total, dmap } = view;
  /** the x axis drawn: by distance only when the run has one */
  const xAxis = axis === 'distance' && dmap.max > 0 ? 'distance' : 'time';
  // A stretch chosen anyhow becomes the range shown: the selection is the range. One dragged is widened to what can be read, a lap or an effort is shown as it is.
  const select = (b: { from: number; to: number }) => setDomain(clampDomain([b.from, b.to], total));
  const selectExactly = (b: { from: number; to: number }) => setDomain(exactDomain([b.from, b.to], total));
  // Clear selection takes off the stretch and every range of values (the runner asked for a way to clear it, its icon shown too).
  const clear = () => { setZoom(null); setMapLed(false); setValues({}); };
  const anySelection = zoom !== null || !!stats?.keep;
  const has = (k: WindowKey) => !!series[k]?.some((v) => v !== null);
  const METRICS = metricsOfRun;
  const domain: Domain = zoom ?? [0, total];
  const setDomain = (d: Domain) => { setMapLed(false); setZoom(d[0] <= 0 && d[1] >= total ? null : d); };
  // The map zoomed or panned by hand: the chart shows the range of time of the route in view.
  const fromMap = (r: { from: number; to: number } | null) => {
    setMapLed(true);
    // A stretch shorter than the chart's least range sits in the middle of it.
    const mid = r ? (r.from + r.to) / 2 : 0;
    const d = r ? clampDomain(r.to - r.from < MIN_SPAN ? [mid - MIN_SPAN / 2, mid + MIN_SPAN / 2] : [r.from, r.to], total) : null;
    setZoom(d && (d[0] > 0 || d[1] < total) ? d : null);
  };
  // A slot is free when empty or holding a metric this run has no data of.
  const free = slots.findIndex((k) => k === null || !has(k));
  /** the metrics drawn (in a slot, with data in the run) */
  const drawnCount = slots.filter((s) => s !== null && has(s)).length;
  const toggle = (k: WindowKey) => {
    const i = slots.indexOf(k);
    if (i < 0 && free < 0) return;
    // One metric stays on the chart at least, as the runner asked.
    if (i >= 0 && has(k) && drawnCount <= 1) return;
    const next = slots.map((s, j) => (j === i ? null : j === free && i < 0 ? k : s));
    setSlots(next);
    if (i >= 0 && focus === k) setFocus(null);
    // A metric taken off the chart takes its range of values with it (unchecking a metric
    // clears its selection): no range filters what is not drawn.
    if (i >= 0) setRange(k, []);
  };
  // Smooth: each line the rolling mean of its seconds over 1/30 of the range shown (span); Raw: every second.
  const colourOf = (k: WindowKey) => lines.find((l) => l.key === k)?.color;
  // The tooltip's head: the time, the distance and the lap.
  const head = (at: number) => {
    const i = run.samples.t.findIndex((s) => s >= at);
    const lap = run.laps.findIndex((l) => at >= l.start && at < l.end);
    return `${clock(at)}${i >= 0 && run.samples.distance[i] !== null ? ` · ${km(run.samples.distance[i]!)} ${distanceUnit()}` : ''}${lap >= 0 ? ` · ${t('lap {n}', { n: lap + 1 })}` : ''}`;
  };
  const zoomed = zoom !== null;
  // The lap the selection is, if it is one.
  const lapIndex = selection ? lapAt(run, selection.from, selection.to) : -1;
  // The pace bars of the laps: from the slowest lap (a short bar) to the fastest (a full one).
  const lapSpeeds = run.laps.map((l) => (l.duration ? l.distance / l.duration : 0)).filter((v) => v > 0);
  const [slowestLap, fastestLap] = [Math.min(...lapSpeeds), Math.max(...lapSpeeds)];
  const lapBar = (v: number) => (v <= 0 ? 0 : fastestLap > slowestLap ? 25 + (75 * (v - slowestLap)) / (fastestLap - slowestLap) : 100);

  const shownStats = stats ? lines.flatMap((l) => { const v = stats.metrics[l.key as WindowKey]; return v ? [{ line: l, v }] : []; }) : [];
  // The key figures of the range (the selection's widget held too little).
  const covered = stats ? run.laps.flatMap((l, i) => (Math.min(l.end, stats.to) - Math.max(l.start, stats.from) > 1 ? [i + 1] : [])) : [];
  // As set in Settings, Screens: of the whole run with nothing selected, of the selection with one (all of them at the
  // bottom, of the run with no selection and of the selection with one); the whole run's distance,
  // moving time and pace as its watch gives them; a figure of the run only (its load) or of a selection only (its laps), and a
  // metric the run has none of (power), left out.
  const statFigure = (k: RunFigure): { label: string; value: string; title?: string; warn?: string } | null => {
    if (!stats) return null;
    const only = RUN_FIGURES.find((f) => f.key === k)?.only;
    // A part of the run: a stretch selected, or the moments the ranges of values keep.
    const part = !!selection || !!stats.keep;
    if ((only === 'run' && part) || (only === 'selection' && !part) || (k === 'laps' && !selection)) return null;
    const label = t(RUN_FIGURES.find((f) => f.key === k)!.name);
    const of = (m: string, s: 'avg' | 'max' = 'avg') => { const v = stats.metrics[m]?.[s]; return v === undefined ? null : runMetric(m, run.metrics).format(v); };
    const formText = effort ? `${effort.form > 0 ? '+' : ''}${number(effort.form)}` : '';
    const distance = part ? stats.distance : run.distance;
    const moving = part ? stats.moving : run.duration;
    switch (k) {
      case 'distance': return { label, value: distance !== null ? `${km(distance)} ${distanceUnit()}` : '–' };
      case 'moving': return { label, value: duration(moving) };
      case 'time': return { label, value: duration(stats.seconds) };
      // A selection's mean pace the chart's, as in the table (core/blocks rangeStats); the whole run as its watch gives it.
      case 'pace': return { label, value: part ? of('speed') ?? '–' : distance && moving ? `${pace(distance / moving)} ${paceUnit()}` : '–' };
      case 'heartRate': return { label, value: of('heartRate') ?? '–' };
      case 'maxHeartRate': return { label, value: of('heartRate', 'max') ?? '–' };
      case 'elevation': return { label, value: stats.ascent !== null ? `+${number(Math.round(toElevation(stats.ascent)))} / −${elevationText(stats.descent ?? 0)}` : '–' };
      case 'hrDrift': {
        // An uneven stretch (intervals, a warm-up and a tempo) greyed out with why: its halves compare unlike efforts.
        const uneven = stats.decoupling !== null && stats.paceVariation !== null && stats.paceVariation > UNEVEN_PACE;
        return {
          label, value: stats.decoupling === null ? '–' : `${signOf(stats.decoupling, 1)}${number(Math.abs(stats.decoupling), 1)} %`,
          title: t("HR drift: the efficiency (speed per heartbeat) of the selection's first half against its second, stops left out (Pa:HR decoupling); above 5 % the heart rate drifted up against the pace"),
          ...(uneven ? { warn: t('The pace changed a lot here (±{n} %), so the two halves compare different efforts and the drift says little. Select an even part, such as one rep or the warm-up.', { n: number(Math.round(stats.paceVariation! * 100)) }) } : {}),
        };
      }
      case 'efficiency': return { label, value: of('efficiency') ?? '–' };
      case 'cadence': { const v = of('cadence'); return v ? { label, value: v } : null; }
      case 'power': { const v = of('power'); return v ? { label, value: v } : null; }
      case 'load': return effort && { label, value: `${Math.round(effort.load)}${effort.estimated ? '*' : ''} ${effort.unit}`, title: effort.estimated ? t('{model}, estimated from the duration: the run lacks what the model needs; form that morning {form}', { model: t(effort.model), form: formText }) : t('{model}; form that morning {form}', { model: t(effort.model), form: formText }) };
      case 'form': return effort && { label, value: formText };
      case 'laps': return { label: covered.length > 1 ? t('laps') : t('lap'), value: covered.length === 0 ? '–' : t('{lap} of {n}', { lap: covered.length === 1 ? covered[0] : `${covered[0]}–${covered[covered.length - 1]}`, n: run.laps.length }) };
      case 'share': return { label, value: `${Math.round(((stats.keep ? stats.seconds : stats.to - stats.from) / total) * 100)} %` };
    }
  };
  const figures = figureKeys.flatMap((k) => { const f = statFigure(k); return f ? [{ key: k, ...f }] : []; });
  // The time in zones of each metric shown that has zones.
  const zoneBars: { line: RunLine; shares: number[] }[] = stats ? lines.flatMap((l) => {
    if (!l.zones?.length) return [];
    const shares = zoneShares(run, l.key as WindowKey, l.zones.length + 1, (v) => zoneOf(l.key, l.zones!, v), stats.from, stats.to, stats.keep);
    return shares ? [{ line: l, shares }] : [];
  }) : [];

  return (
    <div ref={pageRef} className="page run-page">
      <div className="page-head run-head">
        {/* The back link a line of its own; the name, the actions and the labels on one axis under it, aligned as the runner asked. */}
        <div className="run-title">
          <div className="eyebrow"><Link href={back.href} onClick={goBack}>← {backName}</Link>{title && <span> · {date(run.startTime)} · {time(run.startTime)}</span>}</div>
          <h1>{title ?? <>{date(run.startTime)} <span className="muted">· {time(run.startTime)}</span></>}</h1>
        </div>
        {/* What can be done with the run, beside its name (room the figures left at the top once moved to the statistics, for
            Tags and note, Compare run and the like), apart from the watch, the laps and the tags (the groups of buttons ran
            into each other: they stood in one row with them, pills among pills). */}
        <div className="run-actions" role="group" aria-label={t('Actions')}>
          <button type="button" className="btn" onClick={() => void editTags()} title={t("The run's title, workout type, form focus, shoes and a note")}>
            <ActionIcon d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z|M7.5 7.5h.01" />{t('Tags and note')}
          </button>
          <Link className="btn" href={`/compare?items=r:${run.id}:0`} title={t('Open this run in Comparisons, beside your segments and other runs')}>
            <ActionIcon d="M3 17l6-6 4 4 8-8|M14 7h7v7" />{t('Compare this run')}
          </Link>
          <button type="button" className="btn" onClick={() => setBalanceOpen(true)} title={t('How much of the reserve above your critical speed (D′) is left through the run')}>
            <ActionIcon d="M3.5 18a9 9 0 1 1 17 0|M12 14l4-4|M12 14h.01" />{t('D′ balance')}
          </button>
          <WorkoutLink run={run} />
          <SaveAsWorkout run={run} folder={folder} title={title} />
          {(allVideos ? videos : videos.slice(0, FIRST_VIDEOS)).map((v) => (
            <Link key={v.id} className="btn run-video" href={`/motion?id=${encodeURIComponent(v.id)}`} title={t('Your technique in a video of this run: {name}', { name: v.name })}>
              <ActionIcon d="M3 6h12v12H3z|M15 10l6-3v10l-6-3" /><span>{t('Video: {name}', { name: v.name })}</span>
            </Link>
          ))}
          {!allVideos && videos.length > FIRST_VIDEOS && (
            <button type="button" className="btn" onClick={() => setAllVideos(true)}>{tn(videos.length - FIRST_VIDEOS, '{n} more video', '{n} more videos')}</button>
          )}
        </div>
        <span className="spacer" />
        <span className="chip">{run.device}</span>
        {source && <SourceChip source={source} corrected={run.podCorrection?.error ?? null} onOpen={source.pod && podRun ? () => setPodOpen(true) : null} />}
        <span className="chip">{tn(run.laps.length, '{n} lap', '{n} laps')}</span>
        {run.temperature !== null && <span className="chip">{number(run.temperature)} °C</span>}
        {[...new Set([tagged.workoutType, tagged.techniqueCue, ...tagged.tags].filter(Boolean))].map((tag) => <span key={tag} className="chip run-tag">{tag}</span>)}
        {tagged.note && <span className="muted small run-note" title={tagged.note}>✉ {tagged.note}</span>}
      </div>
      {balanceOpen && <BalanceDialog run={run} folder={folder} onClose={() => setBalanceOpen(false)} />}
      {podOpen && podRun && source?.pod && <PodRunDialog pod={podRun} name={source.pod} onClose={() => setPodOpen(false)} />}
      {tagEdit && <TagEditor title={title ?? `${date(run.startTime)} ${time(run.startTime)}`} tag={tagEdit.file.tags[id] ?? {}} gear={tagEdit.gear} dictionary={tagEdit.file.dictionary} onSave={(tag) => void saveTags(tag)} onCancel={() => setTagEdit(null)} />}
      <div className="card run-board pin-host">
        {/* Clear selection at the card's top right, on the line of the metrics, beside Pin (moved to the top right corner, level
            with the metrics): there while a stretch is selected, its room kept, so nothing moves as it comes and goes. */}
        {anySelection && (
          <button type="button" className="btn sm chart-icon clear-selection clear-corner" aria-label={t('Clear selection')} title={t('Clear the selection and show the whole run')} onClick={clear}>
            <ClearSelectionIcon />
          </button>
        )}
        <PinButton folder={folder} kind="run" target={run.id} name={title ?? `${date(run.startTime)} ${time(run.startTime)}`} opts={slots.filter((k) => k !== null).join(',')} />
        <div className="metrics-bar">
          <div className="metric-picker" role="group" aria-label={t('Metrics shown')}>
            {METRICS.filter((m) => has(m.key)).map((m) => {
              const on = slots.includes(m.key);
              const last = on && drawnCount <= 1;
              return (
                <button key={m.key} className={`pill ${on ? 'on' : ''}`} aria-pressed={on} disabled={(!on && free < 0) || last} title={!on && free < 0 ? t('Up to {n} metrics at once: turn one off first', { n: SLOT_COUNT }) : last ? t('One metric stays on the chart at least: turn another on first') : undefined} onClick={() => toggle(m.key)}>
                  {on && <i className="key-line" style={{ background: colourOf(m.key) }} />}{m.title}
                </button>
              );
            })}
          </div>
          <span className="readout sr-only" aria-live="polite">
            {zoomed ? t('{range} of {total}', { range: `${clock(domain[0])}–${clock(domain[1])}`, total: clock(total) }) : `${t('Whole run')} · ${clock(total)}`}
          </span>
        </div>
        <div className="run-top">
          <div ref={chartCol} className={`run-chart-col ${full ? 'full' : ''}`} role={full ? 'dialog' : undefined} aria-modal={full || undefined} aria-label={full ? t('Run chart, expanded') : undefined}>
            {/* The chart's own line: how it is set, and at its right corner Expand, as on the map (at the right, in the chart's
                corner rather than over the map, named Expand, the same as the map's). Clear selection beside it while a
                stretch is selected (the runner wanted it at the top right corner): in this
                line it takes no line of its own, so the chart stays where it is as a stretch is selected. */}
            {!full && (
              <div className="chart-tools">
                <span className="chart-summary muted small">{layout === 'bands' ? t('Bands') : t('Overlaid')} · {xAxis === 'distance' ? t('by distance') : t('by time')}{showBlocks && blocks.length ? ` · ${tn(blocks.length, '{n} segment', '{n} segments')}` : ''}</span>
                <button type="button" data-expand className="btn sm chart-expand" onClick={openFull} aria-label={t('Expand chart')} title={t('The chart on the whole screen; on a phone, turned on its side')}>
                  <FullScreenIcon />
                </button>
              </div>
            )}
            {full && (
              <div className="chart-full-head">
                <b>{title ?? `${date(run.startTime)} ${time(run.startTime)}`}</b>
                <span className="muted small">{zoomed ? `${clock(domain[0])}–${clock(domain[1])}` : t('Whole run')}</span>
                <span className="spacer" />
                {anySelection && <button type="button" className="btn sm chart-icon clear-selection" aria-label={t('Whole run')} title={t('Clear the selection and show the whole run')} onClick={clear}><ClearSelectionIcon /></button>}
                <CollapseButton onClick={closeFull} />
              </div>
            )}
            {/* A segment pointed at in the list beside: its key over the chart, not a line under it that pushed the screen down
                (the runner wanted an overlay, not a note that moves the screen down). */}
            <div className="run-chart-wrap">
              {/* The chart's kind as icons one under another at the chart's left (icons left of the charts, set vertically, as the
                  runner chose): over the run, each metric's distribution, one metric against another; on the whole screen too. */}
              <ChartKindSwitch kinds={['time', 'dist', 'rel', 'laps']} kind={chartKind.kind} onKind={(k) => setChartKind((c) => (k === 'rel' ? { kind: 'rel', x: relAxes.x ?? undefined, y: relAxes.y ?? undefined } : { ...c, kind: k }))} />
              <div className="run-chart-main">
                {chartKind.kind === 'laps' && (lapsChart && run.laps.length > 1
                  ? <RunLaps lines={lines} laps={lapsChart.laps} labels={lapsChart.laps.map((i) => laps[i].label)} part={lapsChart.part} values={lapsChart.values} work={lapsChart.work} recovery={lapsChart.recovery} end={!!chartKind.end} onEnd={(end) => setChartKind((c) => ({ ...c, end }))} height={full ? fullRoom : chartHeight} selected={lapsChart.laps.indexOf(lapIndex)} onPick={(k) => { const l = run.laps[lapsChart.laps[k]]; select({ from: l.start, to: l.end }); }} />
                  : <div className="chart-empty muted small" style={{ height: full ? fullRoom : chartHeight }}>{t('This run has no laps to compare: it was recorded as one lap.')}</div>)}
                {chartKind.kind === 'dist' && <RunDistribution lines={lines} values={distValues} avg={Object.fromEntries(shownStats.map(({ line, v }) => [line.key, v.avg]))} height={full ? fullRoom : chartHeight} />}
                {chartKind.kind === 'rel' && (
                  <RunRelation metrics={metricsOfRun.filter((m) => has(m.key))} xKey={relAxes.x} yKey={relAxes.y} groups={[{ key: 'run', label: t('Run'), color: 'var(--series-1)', points: relPoints }]} countText={(n) => tn(n, '{n} window of 10 s', '{n} windows of 10 s')} about={t('each bin its mean ± SD')} height={(full ? fullRoom : chartHeight) - 34}
                    onSwap={() => setChartKind({ kind: 'rel', x: relAxes.y ?? undefined, y: relAxes.x ?? undefined })} />
                )}
                {chartKind.kind === 'time' && <RunChart x={x} total={total} lines={lines} focus={focus} onFocus={setFocus} domain={domain} onDomain={setDomain} laps={laps}
                  blocks={blocks.filter((b) => showBlocks || b.id === pointed).map((b) => ({ from: b.start, to: b.end, ok: b.status === 'accepted', name: b.name }))}
                  cursor={cursor} onCursor={setCursor} selection={null} onSelect={select} head={head} height={full ? fullHeight : chartHeight} minLane={full ? 36 : undefined} layout={layout} axis={xAxis} dmap={dmap}
                  marks={Object.fromEntries(shownStats.map(({ line, v }) => [line.key, v]))} hot={hot} nameRow={blocks.length > 0} ranges={values} onRange={setRange} kept={kept} />}
                {pointed && !showBlocks && <div className="legend chart-overlay-note" aria-hidden="true"><span><i style={{ background: 'var(--band)', borderTop: '2px solid var(--series-1)' }} />{t('effort of a segment (top line: accepted)')}</span></div>}
              </div>
            </div>
            {/* On the whole screen the statistics under the chart (full screen once had no statistics, and the runner
                asked for them at the bottom): the figures set in Settings, then each metric drawn, its average and its range. */}
            {full && stats && (
              <div className="chart-full-stats" role="region" aria-label={t('Statistics')}>
                <div className="chart-full-stats-head">
                  <b>{t(stats.what)}</b>
                  <span className="muted tnum">{clock(stats.from)}–{clock(stats.to)}</span>
                  {stats.keep && <span className="muted small tnum">{t('{time} in range', { time: duration(stats.seconds) })}</span>}
                </div>
                {/* The run's figures apart from the chart's metrics (the two ran together, and the runner asked to set them
                    apart): the figures each in a cell of its own, the metrics each a tile in its line's colour. */}
                <div className="chart-full-stats-body">
                  <dl className="chart-full-figures">
                    {figures.map((f) => <div key={f.key} data-figure={f.key} className={f.warn ? 'fig-uneven' : undefined} title={f.warn}><dt>{f.label}</dt><dd className="tnum"><FigureValue value={f.value} />{f.warn && <FigureWarn text={f.warn} />}</dd></div>)}
                  </dl>
                  {shownStats.length > 0 && (
                    <dl className="chart-full-lines">
                      {shownStats.map(({ line, v }) => (
                        <div key={line.key} data-metric={line.key} style={{ borderLeftColor: line.color }}>
                          <dt>{line.title}</dt>
                          <dd className="tnum">{line.format(v.avg)}<span className="chart-full-range">{line.tick(v.min)}–{line.tick(v.max)}</span></dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              </div>
            )}
            <div className="legend chart-foot">
              <span><i style={{ background: 'var(--surface-2)' }} />{t('alternate laps')}</span>
              {showBlocks && <span><i style={{ background: 'var(--band)', borderTop: '2px solid var(--series-1)' }} />{t('effort of a segment (top line: accepted)')}</span>}
              <span>{touch ? t('each line on its own scale · drag sideways to select · two fingers to zoom and move · what is shown is the selection') : t('each line on its own scale · drag to select · scroll to zoom at the pointer · what is shown is the selection')}</span>
            </div>
          </div>
          <div className="run-side">
            <RouteMap lat={run.samples.lat} lon={run.samples.lon} t={run.samples.t} cursor={cursor} selection={null} kept={kept} onSelect={select} view={zoom ? { from: zoom[0], to: zoom[1] } : null} follow={!mapLed} onView={fromMap} onFit={() => setMapLed(false)} camera={start.map} onCamera={setMapCam} onExpand={() => setBigMap(true)} />
            {(() => {
              const lapsOpen = !blocks.length || sidePanel === 'laps';
              return (
            <div className={`laps-panel${lapsOpen ? '' : ' closed'}`}>
              <SideHead title={t('Laps')} count={run.laps.length} open={lapsOpen} toggles={blocks.length > 0} controls="run-laps" onOpen={() => setSidePanel('laps')} />
              {lapsOpen && (
              <div className="run-list" id="run-laps" role="region" aria-label={t('Laps of the run')} tabIndex={0}>
                {planned && <p className="lap-plan small"><span className="muted">{t('Planned')}</span> <b>{planned.name}</b>{!planned.follows && <span className="muted"> · {t('its steps differ from the laps')}</span>}</p>}
                <table className="data laps-table" aria-label={t('Laps')}>
                  <thead><tr><th>{t('Lap')}</th><th className="num">{distanceUnit()}</th><th className="num">{t('Time')}</th><th>{t('Pace')}</th></tr></thead>
                  <tbody>
                    {run.laps.map((l, i) => {
                      const v = l.duration ? l.distance / l.duration : 0;
                      return (
                        <tr key={i} className={i === lapIndex ? 'on' : ''} aria-selected={i === lapIndex} onClick={() => selectExactly({ from: l.start, to: l.end })}>
                          <td className="lap-no">{i + 1}{planned?.steps[i] && <LapStepName step={planned.steps[i]} />}</td>
                          <td className="num">{km(l.distance)}</td>
                          <td className="num">{duration(l.duration)}</td>
                          <td className="lap-pace">
                            <span className="lap-pace-bar" aria-hidden="true"><i style={{ width: `${lapBar(v)}%` }} /></span>
                            <span className="tnum">{pace(v)}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              )}
            </div>
              );
            })()}
            {/* The efforts of the runner's segments in this run, under the map and the laps (the right column holding the map, the laps
                and the segments): pointed at, lit on the chart; clicked, selected. */}
            {blocks.length > 0 && (
              <div className={`laps-panel segments-panel${sidePanel === 'segments' ? '' : ' closed'}`}>
                <SideHead title={t('Segments')} count={blocks.length} open={sidePanel === 'segments'} toggles controls="run-segments" onOpen={() => setSidePanel('segments')} />
                {sidePanel === 'segments' && (
                <div className="run-list run-efforts" id="run-segments" role="group" aria-label={t('Efforts of your segments in this run')}>
                  {blocks.map((b) => (
                    <button key={b.id} type="button" className={`run-block${b.status === 'accepted' ? '' : ' rejected'}`} title={b.reasons.length ? t('Not counted: {reasons}', { reasons: b.reasons.map(reasonText).join(' · ') }) : t('Select it on the chart')}
                      onMouseEnter={() => setPointed(b.id)} onMouseLeave={() => setPointed(null)} onFocus={() => setPointed(b.id)} onBlur={() => setPointed(null)} onClick={() => selectExactly({ from: b.start, to: b.end })}>
                      <span className="dot" style={{ background: b.status === 'accepted' ? 'var(--ok)' : 'var(--muted)' }} />
                      <b>{b.name}</b><span className="muted tnum">min {Math.floor(b.start / 60)}–{Math.ceil(b.end / 60)} · {pace(b.metrics.speed)} {paceUnit()}</span>
                    </button>
                  ))}
                </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      {stats && (
        <div className="card range-stats">
          <div className="range-head">
            <h3>{t(stats.what)}</h3>
            {/* The stretch selected a chip as the ranges of values are, × taking it off (the time selection shown as a pill that
                can be cancelled, as the runner asked); the whole run's time as it is. */}
            {selection ? (
              <button type="button" className="runs-tag-chip time-range" aria-label={t('Remove the selected stretch {range}', { range: `${clock(stats.from)}–${clock(stats.to)}` })} title={t('Remove')} onClick={() => { setZoom(null); setMapLed(false); }}>
                <span className="tnum range-span">{clock(stats.from)}–{clock(stats.to)}</span> <span aria-hidden="true">×</span>
              </button>
            ) : <span className="muted tnum range-span">{clock(stats.from)}–{clock(stats.to)}</span>}
            {/* The ranges of values the selection keeps, each a chip taken off by ×. */}
            {Object.entries(values).map(([k, list]) => {
              const m = metricsOfRun.find((x) => x.key === k) ?? runMetric(k, run.metrics);
              // As the numbers read, a pace's too (≥ 7:56 /km: that slow or slower); several ranges apart by commas.
              const text = list.map((r) => {
                const lo = r.min === null ? null : m.tick(r.min);
                const hi = r.max === null ? null : m.tick(r.max);
                return lo && hi ? `${lo}–${hi}` : lo ? `≥ ${lo}` : `≤ ${hi}`;
              }).join(', ');
              return (
                <button key={k} type="button" className="runs-tag-chip value-range" aria-label={t('Remove the range of {metric}', { metric: m.title })} title={t('Remove')} onClick={() => setRange(k, [])}>
                  <span className="muted">{m.short}:</span> {text} {m.unit} <span aria-hidden="true">×</span>
                </button>
              );
            })}
            {stats.keep && <span className="muted small tnum">{t('{time} in range', { time: duration(stats.seconds) })}</span>}
            <span className="spacer" />
            {selection && (
              <Link className="btn sm primary" title={t('Compare this part with the efforts like it in your other runs: the same route, or the same distance, terrain and pace')} href={`/compare?similar=${encodeURIComponent(`${id}~${selection.from}~${selection.to}`)}`}>
                {t('Compare similar')}
              </Link>
            )}
            {!selection && !stats.keep && <span className="muted small">{t('Select a part of the run on the chart, the map or a lap, or drag the top or bottom line of a band to keep its values, to see its statistics.')}</span>}
          </div>
          <div className="range-body">
          <div className="range-side">
            <dl className="sel-figures">
              {figures.map((f) => <div key={f.key} data-figure={f.key} className={[f.key === 'load' ? 'run-load' : '', f.warn ? 'fig-uneven' : ''].filter(Boolean).join(' ') || undefined} title={f.warn ?? f.title}><dt>{f.label}</dt><dd className="tnum"><FigureValue value={f.value} />{f.warn && <FigureWarn text={f.warn} />}</dd></div>)}
            </dl>
          </div>
          {shownStats.length ? (
            // The table scrolls sideways on a narrow screen: the region takes the focus, so the keyboard can scroll it.
            <div className="table-scroll" tabIndex={0} role="region" aria-label={t('Statistics of the part shown')}>
            <table className="data stats-grid" aria-label={t('Statistics')}>
              <thead>
                <tr>
                  <th scope="col">{t('Metric')}</th>
                  <th scope="col" className="num">{t('Min')}</th><th scope="col" className="num">{t('Avg')}</th><th scope="col" className="num">{t('Max')}</th>
                  {selection && <th scope="col" className="num" title={t("The mean over the selection's last {n} s of movement (of a selection under a minute, its second half): in intervals the heart rate at the end of a rep says more than its mean", { n: END_SECONDS })}>{t('End')}</th>}
                  {selection && <th scope="col" className="num" title={t('The least-squares change of the metric per 10 minutes over the selection')}>{t('Trend /10 min')}</th>}
                  {zoneBars.length > 0 && <th scope="col" title={t('The share of the moving time in each zone (Settings)')}>{t('Zones')}</th>}
                </tr>
              </thead>
              <tbody>
                {shownStats.map(({ line, v }) => (
                  <tr key={line.key}>
                    <th scope="row"><i className="key-line" style={{ background: line.color }} /> {line.title}</th>
                    {(['min', 'avg', 'max'] as const).map((k) => (
                      <td key={k} className={`num stat-cell ${hot?.key === line.key && hot.stat === k ? 'hot' : ''}`} data-metric={line.key} data-stat={k}
                        onMouseEnter={() => setHot({ key: line.key, stat: k })} onMouseLeave={() => setHot(null)}>
                        {k === 'avg' ? <b>{line.format(v[k])}</b> : line.format(v[k])}
                      </td>
                    ))}
                    {selection && <td className="num end-cell" data-metric={line.key}>{v.end === null ? '–' : line.format(v.end)}</td>}
                    {selection && <td className="num trend-cell">{v.trend === null ? '–' : `${v.trend >= 0 ? '+' : '−'}${line.format(Math.abs(v.trend))}`}</td>}
                    {zoneBars.length > 0 && <td className="zones-cell">{(() => {
                      const zb = zoneBars.find((z) => z.line.key === line.key);
                      if (!zb) return <span className="muted">–</span>;
                      return (
                        <div className="zone-bar" role="img" aria-label={t('{metric} time in zones: {shares}', { metric: line.title, shares: zb.shares.map((p, i) => `Z${i + 1} ${Math.round(p * 100)} %`).join(', ') })}>
                          {zb.shares.map((p, i) => p > 0 && (
                            <span key={i} className="zone-share" style={{ width: `${p * 100}%`, background: zoneTint(i, zb.shares.length, 35) }} title={`Z${i + 1} · ${Math.round(p * 100)} %`}>
                              {p >= 0.18 ? `Z${i + 1} ${Math.round(p * 100)}%` : ''}
                            </span>
                          ))}
                        </div>
                      );
                    })()}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          ) : (
            <div className="muted small range-foot">{t('Turn a metric on above the chart to see its statistics here.')}</div>
          )}
          </div>
        </div>
      )}
      {bigMap && (
        <RouteExpanded lat={run.samples.lat} lon={run.samples.lon} t={run.samples.t} start={view.w.start[0] ?? 0} step={view.w.start.length > 1 ? view.w.start[1] - view.w.start[0] : 10}
          metrics={mapMetrics}
          initial={focus ?? slots.find((k) => k !== null) ?? 'speed'} onClose={() => setBigMap(false)} />
      )}
    </div>
  );
}

/**
 * A figure's value with its unit smaller, after its number, free to go under it where the column is narrow (a long
 * value with its unit ran over the line beside the figures). The unit is what follows the last space.
 */
function FigureValue({ value }: { value: string }) {
  const at = value.lastIndexOf(' ');
  const unit = at > 0 ? value.slice(at + 1) : '';
  if (!unit || !/[^\d.,:+\-−–]/.test(unit)) return <>{value}</>;
  return <><span className="fig-num">{value.slice(0, at)}</span> <span className="fig-unit">{unit}</span></>;
}

/**
 * The head of a panel of the run's side: its name and count (no hint to click one: the open panel says enough: a hint to click
 * one already open made no sense); with another panel beside it, a button that opens it and closes the other.
 */
function SideHead({ title, count, open, toggles, controls, onOpen }: { title: string; count: number; open: boolean; toggles: boolean; controls: string; onOpen: () => void }) {
  const inner = (
    <>
      <h3>{title}</h3><span className="muted tnum">{count}</span>
      {toggles && <span className={`side-chevron${open ? ' open' : ''}`} aria-hidden="true">›</span>}
    </>
  );
  if (!toggles) return <div className="laps-head">{inner}</div>;
  return <button type="button" className="laps-head side-toggle" aria-expanded={open} aria-controls={open ? controls : undefined} onClick={onOpen}>{inner}</button>;
}

/** The mark of a figure that says little here, its reason told on hover and to a screen reader. */
function FigureWarn({ text }: { text: string }) {
  return <span className="fig-warn" role="img" aria-label={text}>ⓘ</span>;
}

/** An error as the runner reads it: "+6.8 %", its sign written. */
const signed = (share: number) => `${share >= 0 ? '+' : '−'}${number(Math.round(Math.abs(share) * 1000) / 10)} %`;

/**
 * What the run's pace and distance come from, by the watch's name (in every run the source of speed and distance,
 * Stryd or the watch, shown, and the runner can override it): the foot pod with its error and whether it is
 * corrected, the GPS when the watch took the speed from it, or the watch. Another pod, or none, is set for the run in
 * Tags and note; with a pod it opens the pod's error against the pace in the run (requirement "Foot pod error by pace of a run").
 */
function SourceChip({ source, corrected, onOpen }: { source: { pod: string | null; basis: PodBasis; error: number | null }; corrected: number | null; onOpen: (() => void) | null }) {
  const { pod, basis, error } = source;
  const text = !pod || basis === 'watch' ? t('Pace from the watch')
    : basis === 'gpsSpeed' ? t('Pace from GPS · {pod} worn', { pod })
    : corrected !== null ? t('Pace from {pod} · corrected {error}', { pod, error: signed(corrected) })
    : error !== null ? t('Pace from {pod} · off by {error}, not corrected', { pod, error: signed(error) })
    : t('Pace from {pod}', { pod });
  if (onOpen) return <button type="button" className="chip run-source as-button" onClick={onOpen} title={t('The foot pod’s error against the pace in this run; what the pace comes from is changed in Tags and note')}>{text}</button>;
  return <span className="chip run-source" title={t('What the pace and distance come from: change it in Tags and note')}>{text}</span>;
}

const HELD_MARK = { within: '✓', under: '↓', over: '↑' } as const;
const HELD_WORDS = { within: msg('held as asked'), under: msg('under what was asked'), over: msg('over what was asked') } as const;

/** A lap's step of the planned workout, and whether it held the intensity asked: ✓ within, ↓ under, ↑ over. */
function LapStepName({ step }: { step: NonNullable<PlannedRun['steps'][number]> }) {
  return (
    <span className="lap-step" title={step.why ?? undefined}>
      {step.label}
      {step.held && <i className={`lap-held ${step.held}`} role="img" aria-label={t(HELD_WORDS[step.held])}>{HELD_MARK[step.held]}</i>}
    </span>
  );
}
