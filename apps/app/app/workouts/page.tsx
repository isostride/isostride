'use client';

import { Suspense } from 'react';
import { eager } from '@/components';
import { useLocale } from '@/lib/client';
import { t } from '@/lib/i18n';

// The library, loaded beside the screen: it stays within its budget of scripts.
const WorkoutLibrary = eager(() => import('../plan/WorkoutLibrary').then((m) => m.WorkoutLibrary));

/**
 * The Workouts screen of the side menu, between Plan and Segments (the runner's "treningi wynies na menu boczne ... w kolejnosci
 * plan -> treningi -> segmemntyu"): the library of workouts, built step by step, put on a day, sent to COROS and compared by the
 * runs done as them.
 */
export default function WorkoutsPage() {
  useLocale();
  return (
    <div className="page wide-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Built step by step, put on a day, compared by the runs done')}</div>
          <h1>{t('Workouts')}</h1>
        </div>
      </div>
      {/* The library reads the workout asked for in the link. */}
      <Suspense fallback={null}><WorkoutLibrary /></Suspense>
    </div>
  );
}
