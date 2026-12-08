'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFolder, useOpenFolder } from '@/lib/client';
import { PATHS, readJson } from '@/lib/fs';
import type { RunsIndex } from '@/lib/kernel';
import { PLAN_CHANGED, anchorsOf, readPlan, todayDay, writePlan, type Anchors, type PlanFile } from '@/lib/plan';
import { VALUES_CHANGED, readSettings, valuesOn } from '@/lib/settings';
import { loadUnit } from './words';

/** The runs of the days before today the usual pace is taken of, days (the model's choice: 90, as the thresholds of the runs). */
const PACE_DAYS = 90;

/** The runs of the last 90 days. */
function recentRuns(index: RunsIndex | null, today: string) {
  const since = new Date(`${today}T12:00:00`).getTime() - PACE_DAYS * 86_400_000;
  return (index?.runs ?? []).filter((r) => Date.parse(r.startTime) >= since && r.avgSpeed > 0);
}

/** The median time per km of the runs, s/km; null without runs. */
function usualPace(runs: { avgSpeed: number }[]): number | null {
  const paces = runs.map((r) => 1000 / r.avgSpeed).sort((a, b) => a - b);
  return paces.length ? paces[Math.floor(paces.length / 2)] : null;
}

type Settings = Awaited<ReturnType<typeof readSettings>>;

/**
 * The planner's file and the runner's values a plan is estimated by (today's, from the Log's measurements and
 * Settings), read before anything is drawn; a change saved here or on another screen read again. `runs`: the
 * index of runs when the screen has it read already (the Log), else read here.
 */
export function usePlanner(runs?: RunsIndex | null): {
  file: PlanFile | null; anchors: Anchors | null; index: RunsIndex | null; loadUnit: string; save: (next: PlanFile) => Promise<void>; demo: boolean;
  /** the time constants of fitness and fatigue of Settings, days */
  form: { fitnessDays: number; fatigueDays: number } | null;
} {
  const { folder } = useOpenFolder();
  const { state } = useFolder();
  const [file, setFile] = useState<PlanFile | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [own, setOwn] = useState<RunsIndex | null>(null);
  const given = runs !== undefined;
  const index = given ? runs : own;
  const load = useCallback(async () => {
    const [plan, s, r] = await Promise.all([readPlan(folder), readSettings(folder), given ? null : readJson<RunsIndex>(folder, PATHS.runsIndex)]);
    setSettings(s);
    if (!given) setOwn(r);
    setFile(plan);
  }, [folder, given]);
  useEffect(() => {
    const again = () => { load().catch(() => {}); };
    again();
    window.addEventListener(PLAN_CHANGED, again);
    window.addEventListener(VALUES_CHANGED, again);
    return () => { window.removeEventListener(PLAN_CHANGED, again); window.removeEventListener(VALUES_CHANGED, again); };
  }, [load]);
  const anchors = useMemo(() => {
    if (!settings) return null;
    const today = todayDay();
    const runs = recentRuns(index, today);
    return anchorsOf(valuesOn(settings, today), { load: settings.performance.load, sex: settings.performance.sex, runPace: usualPace(runs), runs });
  }, [settings, index]);
  const form = useMemo(() => (settings ? { fitnessDays: settings.performance.fitnessDays, fatigueDays: settings.performance.fatigueDays } : null), [settings]);
  const save = useCallback(async (next: PlanFile) => {
    setFile(next);
    await writePlan(folder, next);
  }, [folder]);
  return { file, anchors, index, loadUnit: anchors ? loadUnit(anchors) : '', save, demo: state.status === 'open' && !!state.demo, form };
}

/**
 * A list's item open in an editor: a copy of it changed until saved, and whether it differs from the one saved.
 * Another opened over changes not saved asks first (`ask`, true to let them go), unless forced.
 */
export function useDraft<T extends { id: string }>(items: T[], ask?: (draft: T) => Promise<boolean>) {
  const [open, setOpen] = useState<string | null>(items[0]?.id ?? null);
  const [draft, setDraft] = useState<T | null>(items[0] ? structuredClone(items[0]) : null);
  const stored = items.find((x) => x.id === open) ?? null;
  const dirty = !!draft && (!stored || JSON.stringify(stored) !== JSON.stringify(draft));
  const choose = async (x: T | null, force = false): Promise<boolean> => {
    if (!force && dirty && ask && !(await ask(draft!))) return false;
    setOpen(x?.id ?? null);
    setDraft(x ? structuredClone(x) : null);
    return true;
  };
  return { open, draft, setDraft, stored, choose, dirty };
}

/** How long a change rests before it is saved by itself, ms (the model's choice: typing is not written key by key). */
const AUTOSAVE_MS = 400;

/**
 * A draft saved by itself a moment after its last change, and at once when the editor closes; `take` gives the
 * change still waiting (null: none) and cancels its saving, for a caller that saves it with more.
 */
export function useAutosave<T>(draft: T | null, dirty: boolean, write: (draft: T) => void): { take: () => T | null } {
  const waiting = useRef<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writeRef = useRef(write);
  useEffect(() => { writeRef.current = write; }, [write]);
  const take = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const d = waiting.current;
    waiting.current = null;
    return d;
  }, []);
  useEffect(() => {
    if (!draft || !dirty) { waiting.current = null; return; }
    waiting.current = draft;
    timer.current = setTimeout(() => { const d = take(); if (d) writeRef.current(d); }, AUTOSAVE_MS);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [draft, dirty, take]);
  useEffect(() => () => { const d = take(); if (d) writeRef.current(d); }, [take]);
  return { take };
}
