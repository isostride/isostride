'use client';

import { msg, t } from '@/lib/i18n';

/** How a chart shows its data: over the run (or the dates), each metric's distribution, one metric against another. */
export type ChartKind = 'time' | 'dist' | 'rel';

const KINDS: [ChartKind, string][] = [['time', msg('Over the run')], ['dist', msg('Distribution')], ['rel', msg('Relation')]];

/** The icon of a chart's kind: a line over time, the bars of a distribution, points along a trend. */
function ChartKindIcon({ kind }: { kind: ChartKind }) {
  return (
    <svg width="18" height="16" viewBox="0 0 24 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === 'time' && <><path d="M2 18h20" opacity="0.45" /><path d="M3 14l5-6 4 3 5-7 4 4" /></>}
      {kind === 'dist' && <><path d="M2 18h20" opacity="0.45" /><path d="M5 18v-4M9 18v-9M13 18v-13M17 18v-7M21 18v-3" strokeWidth="2.6" /></>}
      {kind === 'rel' && <><path d="M3 17L21 4" opacity="0.5" /><circle cx="5" cy="13" r="1.4" fill="currentColor" /><circle cx="9" cy="14" r="1.4" fill="currentColor" /><circle cx="11" cy="9" r="1.4" fill="currentColor" /><circle cx="15" cy="10" r="1.4" fill="currentColor" /><circle cx="17" cy="5" r="1.4" fill="currentColor" /><circle cx="20" cy="7" r="1.4" fill="currentColor" /></>}
    </svg>
  );
}

/**
 * The chart's kinds as icons one under another at the chart's left (the runner's "jako ikony ... na lewo od wykresow", "ok
 * wertykalnie", near its top: "ma byc np. u gory ale nie przy samej krawedzi"), each named when pointed at; on the Run screen
 * and on Compare ("w compare chce uzyc tego samego co zrobilem dla runa"). `timeName` names the first (Over the dates on Compare).
 */
export function ChartKindSwitch({ kind, onKind, timeName, vertical = true, off = [] }: { kind: ChartKind; onKind: (k: ChartKind) => void; timeName?: string; /** the kinds greyed out, of no sense for what is shown (a saved analysis's) */ off?: ChartKind[]; /** a column at the charts' left (the Run screen), or the screen's tabs over them (Compare: "daj horyzontalnie nad wykresami", "chodzi mi o to": as Performance's) */ vertical?: boolean }) {
  const name = (k: ChartKind, n: string) => (k === 'time' && timeName ? timeName : t(n));
  if (!vertical) {
    return (
      <div className="tabs page-tabs chart-kind-tabs" role="tablist" aria-label={t('Chart')}>
        {KINDS.map(([k, n]) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} disabled={off.includes(k)} title={off.includes(k) ? t('Not a view of this analysis') : undefined} onClick={() => onKind(k)}>
            <ChartKindIcon kind={k} />
            <span>{name(k, n)}</span>
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="segmented chart-kind vertical" role="radiogroup" aria-label={t('Chart')}>
      {KINDS.map(([k, n]) => {
        const label = name(k, n);
        return (
          <button key={k} type="button" role="radio" aria-checked={kind === k} aria-label={label} title={label} className={kind === k ? 'on' : ''} onClick={() => onKind(k)}>
            <ChartKindIcon kind={k} />
          </button>
        );
      })}
    </div>
  );
}
