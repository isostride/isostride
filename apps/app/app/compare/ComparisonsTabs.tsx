'use client';

import { useRouter } from 'next/navigation';
import { msg, t } from '@isostride/core/i18n';

/** The tabs of Comparisons: the comparisons, and the segments they compare (each its own link: /compare, /segments). */
// i18n-ignore: the links of the tabs, not texts
const TABS = [{ key: 'comparisons', href: '/compare', name: msg('Comparisons') }, { key: 'segments', href: '/segments', name: msg('Segments') }] as const;
export type ComparisonsTab = (typeof TABS)[number]['key'];

/**
 * The Comparisons screen's sections as tabs under its head, as Fitness has them (the runner moved the segments
 * into the comparisons: a comparison is of segments): Comparisons, the saved comparisons and the one open,
 * and Segments, every segment kept and those the app found. Comparisons pressed with a comparison open goes back to
 * the list of the saved ones.
 */
export function ComparisonsTabs({ tab }: { tab: ComparisonsTab }) {
  const router = useRouter();
  return (
    <div className="tabs page-tabs" role="tablist" aria-label={t('Comparisons sections')}>
      {TABS.map((tb) => (
        <button key={tb.key} type="button" role="tab" aria-selected={tab === tb.key} className={tab === tb.key ? 'on' : ''} onClick={() => router.push(tb.href)}>{t(tb.name)}</button>
      ))}
    </div>
  );
}
