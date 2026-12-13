'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { t } from '@isostride/core/i18n';

/** What a link of the pivot carries (its rows, columns, values and filter, the value charted, the saved one open). */
const PIVOT = new Set(['rows', 'cols', 'values', 'col', 'chart', 'filter', 'a']);

export default function FormerAnalysisPage() {
  return <Suspense><Former /></Suspense>;
}

/**
 * The former link of the pivot's screen, now Statistics at /statistics: a link of the pivot opens there with all
 * it carries; a link of the earlier Analysis screen (v=, items=, def=…) opens Comparisons, a segment it named
 * (def=…) its item there.
 */
function Former() {
  const router = useRouter();
  const params = useSearchParams();
  const compare = [...params.keys()].some((k) => !PIVOT.has(k));
  useEffect(() => {
    const q = new URLSearchParams(params.toString());
    if (compare) {
      const def = q.get('def');
      if (def && !q.has('items')) { q.delete('def'); q.set('items', `b:${def}:0`); }
      router.replace(`/compare?${q.toString()}`);
    } else router.replace(`/statistics${q.size ? `?${q.toString()}` : ''}`);
  }, [compare, router, params]);
  return <div className="page muted">{compare ? t('Opening Comparisons…') : t('Opening Statistics…')}</div>;
}
