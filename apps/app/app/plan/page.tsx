'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useMemo } from 'react';
import { eager } from '@/components';
import { useLocale } from '@/lib/client';
import { t } from '@/lib/i18n';
import { type DoneRun } from '@/lib/plan';
import { localDay } from '@/lib/log';
import { usePlanner } from './usePlanner';

// The plans, loaded beside the screen: it stays within its budget of scripts.
const PlansTab = dynamic(() => import('./PlansTab').then((m) => m.PlansTab), { ssr: false });
// The load and form ahead, loaded at once beside the screen: Banister's model (lib/load) stays out of its first scripts.
const LoadAhead = eager(() => import('./LoadAhead').then((m) => m.LoadAhead));

/**
 * The Plan screen (need "Training planner": "biblioteka treningów i plany wielotygodniowe na osobnym ekranie Plan"):
 * the load of the weeks gone by against the weeks planned and the form ahead (the runner's "wykres z trimpami pokaz
 * w zakladce plan"), then the plans of weeks. The library of workouts is in Settings › Workouts ("treningi -
 * tworzenie i zadzadzane ... przenies do settings"), COROS's import and export in Settings › Data.
 */
export default function PlanPage() {
  useLocale();
  const planner = usePlanner();
  const runs = useMemo<DoneRun[]>(() => (planner.index?.runs ?? []).map((r) => ({ id: r.id, day: localDay(r.startTime), distance: r.distance, duration: r.duration, laps: r.laps })), [planner.index]);
  return (
    <div className="page wide-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Plans of weeks, their load and the form ahead')}</div>
          <h1>{t('Plan')}</h1>
        </div>
        <span className="spacer" />
        <Link className="btn" href="/settings?tab=workouts">{t('Workout library')}</Link>
      </div>
      {planner.file && planner.anchors && <LoadAhead file={planner.file} anchors={planner.anchors} index={planner.index} form={planner.form} />}
      {planner.file && planner.anchors && <PlansTab file={planner.file} anchors={planner.anchors} runs={runs} save={planner.save} demo={planner.demo} />}
    </div>
  );
}
