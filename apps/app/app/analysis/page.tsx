'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { eager } from '@/components';
import { t } from '@/lib/i18n';

// The content loads after the frame of the page (ADR "Built with React": 200 KB of script per route).
const Analysis = eager(() => import('./Analysis').then((m) => m.Analysis), () => <div className="page wide-page"><div className="page-head"><h1>{t('Analyses')}</h1></div></div>);

/** What the Analysis screen's own link carries: the pivot's rows, columns, values and filter, the value charted, and the saved analysis open. */
const OWN = new Set(['rows', 'cols', 'values', 'col', 'filter', 'a']);

export default function AnalysisPageWrapper() {
  return <Suspense><AnalysisPage /></Suspense>;
}

/**
 * Analysis (requirement "Analysis as a pivot"): a pivot of the runner's training. The
 * former Analysis screen is Compare: a link of before (items=…, def=…, a saved analysis, a view)
 * opens Compare with all it carries; a segment it named (def=…) is its item there.
 */
function AnalysisPage() {
  const router = useRouter();
  const params = useSearchParams();
  const former = [...params.keys()].some((k) => !OWN.has(k));
  useEffect(() => {
    if (!former) return;
    const q = new URLSearchParams(params.toString());
    const def = q.get('def');
    if (def && !q.has('items')) { q.delete('def'); q.set('items', `b:${def}:0`); }
    router.replace(`/compare?${q.toString()}`);
  }, [former, router, params]);
  if (former) return <div className="page muted">{t('Opening Comparisons…')}</div>;
  return <Analysis />;
}
