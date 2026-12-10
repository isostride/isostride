'use client';

import { useEffect, useState } from 'react';
import { RECOMMENDATIONS_PATH, type BlockDefinitionsFile } from '@/lib/blocks';
import type { SavedAnalysesFile } from '@/lib/compare';
import { PATHS, readJson, type DataFolder } from '@/lib/fs';
import type { RunsIndex } from '@/lib/kernel';
import { useLocale } from '@/lib/client';
import { dateText, number, signOf, t, tn } from '@/lib/i18n';
import { formSeries } from '@/lib/load';
import { anchorsOf, PLAN_CHANGED, planNow, readPlan, recentRuns, todayDay, usualPace } from '@/lib/plan';
import { readSettings, today as localToday, valuesOn } from '@/lib/settings';
import { useDataVersion } from './dataVersion';

const short = (iso: string) => dateText(iso, { day: 'numeric', month: 'short' });
const pad = (n: number) => String(n).padStart(2, '0');
/** The local day of a run's start, yyyy-mm-dd, as the Log puts it. */
const dayOf = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/**
 * What fills the side menu (the menu looked empty and is filled out; requirement "Side menu with the
 * data"): a line of facts under each screen, handed to the menu (this week's running under them
 * taken out for now). Read from the data folder's files when the data or the screen change; loaded after the
 * screen, so no screen's script grows. It draws nothing itself.
 */
export function SidebarFacts({ folder, path, onFacts }: { folder: DataFolder; path: string; onFacts: (facts: Record<string, string>) => void }) {
  const version = useDataVersion();
  // The facts are written in the language in use, again when it changes.
  const lang = useLocale();
  // The planner's file written (a workout added, a day planned): the Plan's and the Workouts' facts read again.
  const [planned, setPlanned] = useState(0);
  useEffect(() => {
    const again = () => setPlanned((n) => n + 1);
    window.addEventListener(PLAN_CHANGED, again);
    return () => window.removeEventListener(PLAN_CHANGED, again);
  }, []);
  useEffect(() => {
    let live = true;
    (async () => {
      const [index, defs, recs, saved, settings, plan, pivots] = await Promise.all([
        readJson<RunsIndex>(folder, PATHS.runsIndex),
        readJson<BlockDefinitionsFile>(folder, PATHS.blockDefinitions),
        readJson<{ recommendations: unknown[] }>(folder, RECOMMENDATIONS_PATH),
        readJson<SavedAnalysesFile>(folder, PATHS.analyses),
        readSettings(folder),
        readPlan(folder),
        readJson<SavedAnalysesFile>(folder, PATHS.pivots),
      ]);
      if (!live) return;
      const runs = [...(index?.runs ?? [])].sort((a, b) => a.startTime.localeCompare(b.startTime));
      const last = runs[runs.length - 1] ?? null;
      const kept = (defs?.definitions ?? []).filter((d) => d.status === 'active').length;
      const suggested = recs?.recommendations.length ?? 0;
      const analyses = saved?.analyses.length ?? 0;
      // The form today, as the Dashboard and Performance compute it.
      const days = formSeries(runs.filter((r) => typeof r.load === 'number').map((r) => ({ startTime: r.startTime, load: r.load as number })), settings.performance, localToday());
      const form = days.length ? days[days.length - 1].form : null;
      // The plans today: how much of the plan running now was run, and the next workout (the share of the plan done).
      const day = todayDay();
      const recent = recentRuns(runs, day);
      const anchors = anchorsOf(valuesOn(settings, day), { load: settings.performance.load, sex: settings.performance.sex, runPace: usualPace(recent), runs: recent });
      const now = planNow(plan, runs.map((r) => ({ id: r.id, day: dayOf(r.startTime), distance: r.distance, duration: r.duration, laps: r.laps })), anchors, day);
      const nextDay = now.next ? dateText(`${now.next.day}T12:00:00`, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
      const planFact = now.applied && now.applied.due
        ? `${t('{pct} % of the plan done', { pct: Math.round((100 * now.applied.run) / now.applied.due) })}${now.next ? ` · ${t('next {day}', { day: nextDay })}` : ''}`
        : now.next ? t('Next {name}, {day}', { name: now.next.workout.name || t('Workout'), day: nextDay }) : t('Nothing planned');
      onFacts({
        '/dashboard': t('What matters to you'),
        '/': runs.length ? t('{runs} · last {date}', { runs: tn(runs.length, '{n} run', '{n} runs'), date: short(last!.startTime) }) : t('No run yet'),
        '/segments': `${tn(kept, '{n} kept', '{n} kept')}${suggested ? ` · ${tn(suggested, '{n} suggested', '{n} suggested')}` : ''}`,
        '/compare': analyses ? tn(analyses, '{n} saved comparison', '{n} saved comparisons') : t('Trends, efforts, A/B'),
        '/analysis': pivots?.analyses.length ? tn(pivots.analyses.length, '{n} saved analysis', '{n} saved analyses') : t('Pivot of your training'),
        '/plan': planFact,
        '/workouts': plan.library.length ? tn(plan.library.length, '{n} workout in the library', '{n} workouts in the library') : t('No workout yet'),
        '/performance': form === null ? t('Load, capacity, models') : t('Form {form} today', { form: `${signOf(form)}${number(Math.abs(Math.round(form)))}` }),
        '/settings': t('Data, models, zones'),
      });
    })().catch(() => undefined);
    return () => { live = false; };
    // The facts follow the data and the screen (a segment saved, an analysis kept, the plan written).
  }, [folder, version, path, onFacts, lang, planned]);

  return null;
}
