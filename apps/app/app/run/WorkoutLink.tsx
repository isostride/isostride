'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { notify } from '@/components';
import { SHOWN_WORDS, encodeRule, isAutoLapRun, patternName, patternOf, ruleOf } from '@isostride/core/blocks';
import { date } from '@isostride/core/format';
import type { DataFolder } from '@isostride/core/fs';
import { t } from '@isostride/core/i18n';
import type { RunFile } from '@isostride/core/kernel';
import { readPlan, saveWorkout, workoutOfLaps, changePlan } from '@isostride/core/plan';

/**
 * Compare with the previous run of a workout's layout (requirement "Previous workout of a layout"):
 * shown when at least two laps of the run were run as efforts; opens the Efforts tab of Analysis on
 * the reps of every run of the layout, by run, the change from the previous one on top. Loaded after the
 * screen, as the budget wants.
 */
export function WorkoutLink({ run }: { run: Pick<RunFile, 'id' | 'laps' | 'duration' | 'distance'> }) {
  const laps = patternOf(run.laps, run.distance > 0 ? run.duration / run.distance : 0);
  if (laps.filter((p) => p.effort).length < 2) return null;
  const code = encodeRule(ruleOf({ type: 'pattern', laps, tolerance: 0.03 }));
  return (
    <Link className="btn" href={`/compare?items=q:${code}:0`} title={t('Compare this workout rep by rep with the previous run of its layout')}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /><path d="M12 8v4l3 2" /></svg>
      {t('Compare with the previous {layout}', { layout: patternName(laps, SHOWN_WORDS) })}
    </Link>
  );
}

/**
 * A run of reps kept as a workout of the library (the third of the four steps proposed, all taken by the runner): its laps read
 * as steps (core/plan workoutOfLaps), named by the run's title, opened on the Workouts screen to be put on a day or sent to COROS.
 * Not for a run lapped by the watch alone (auto-laps), nor one without reps.
 */
export function SaveAsWorkout({ run, folder, title }: { run: Pick<RunFile, 'laps' | 'startTime'>; folder: DataFolder; title: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (run.laps.length < 2 || isAutoLapRun(run.laps) || !workoutOfLaps(run.laps, '')) return null;
  const keep = async () => {
    setBusy(true);
    try {
      const w = workoutOfLaps(run.laps, title || t('Workout of {day}', { day: date(run.startTime) }))!;
      const plan = await readPlan(folder);
      await changePlan(folder, plan, saveWorkout(plan, w));
      router.push(`/workouts?workout=${encodeURIComponent(w.id)}`);
    } catch {
      notify({ text: t('The workout could not be saved.') });
      setBusy(false);
    }
  };
  return (
    <button type="button" className="btn" disabled={busy} onClick={() => void keep()} title={t("Keep this run's laps as a workout of the library: each lap a step, the faster ones the reps at their pace")}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
      {t('Save as workout')}
    </button>
  );
}
