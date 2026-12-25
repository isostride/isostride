'use client';

import { Suspense } from 'react';
import { eager } from '@/components';
import { useLocale } from '@/lib/client';

// The whole screen beside its page: the player, the charts and the calculations load only here.
const MotionScreen = eager(() => import('./MotionScreen').then((m) => m.MotionScreen));

/** The Motion screen: running technique measured from a video (ADR "Motion inside IsoStride"). */
export default function MotionPage() {
  useLocale();
  return <div className="page wide-page motion"><Suspense fallback={null}><MotionScreen /></Suspense></div>;
}
