'use client';

import { Suspense } from 'react';
import { eager } from '@/components';
import { t } from '@isostride/core/i18n';

// The content loads after the frame of the page (ADR "Built with React": 200 KB of script per route).
const Analysis = eager(() => import('./Analysis').then((m) => m.Analysis), () => <div className="page wide-page"><div className="page-head"><h1>{t('Statistics')}</h1></div></div>);

export default function StatisticsPage() {
  return <Suspense><Analysis /></Suspense>;
}
