'use client';

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import { eager } from '@/components';
import { useLocale } from '@/lib/client';
import { t } from '@isostride/core/i18n';
import { type DoneRun } from '@isostride/core/plan';
import { localDay } from '@isostride/core/log';
import { usePlanner } from './usePlanner';

// The load and form ahead, loaded at once beside the screen: Banister's model (core/load) stays out of its first scripts.
const LoadAhead = eager(() => import('./LoadAhead').then((m) => m.LoadAhead));
// The plans, loaded beside the screen: it stays within its budget of scripts. Drawn with the load over them there
// already, or it would push down the week they open at.
const PlansTab = dynamic(() => Promise.all([import('./PlansTab'), LoadAhead.preload()]).then(([m]) => m.PlansTab), { ssr: false });

/**
 * The Plan screen (need "Training planner": a library of workouts and plans of many weeks on a screen of its own):
 * the load of the weeks gone by against the weeks planned and the form ahead (the runner wanted the chart of TRIMP
 * on the Plan tab), then the plans of weeks. The library of workouts is the Workouts screen of the side menu (as the
 * runner asked), COROS's import and export in Settings › Data.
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
      </div>
      {planner.file && planner.anchors && <LoadAhead file={planner.file} anchors={planner.anchors} index={planner.index} form={planner.form} />}
      {planner.file && planner.anchors && <PlansTab file={planner.file} anchors={planner.anchors} runs={runs} save={planner.save} demo={planner.demo} />}
    </div>
  );
}
