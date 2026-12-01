import type { BlockInstance } from '@/lib/blocks';
import { msg } from '@/lib/i18n';
import { formatItems } from './analysis';
import { fieldValue, valueOf, type ContextField } from './select';

/**
 * Analyses offered to add to the saved ones, as the suggested tags are (the runner's "stworz mi kilka domyslnych ... ale do
 * dodania .. tak jak zrobiles z tagami ... np. porownaj buty"): each a way of looking at one of the runner's segments, made a
 * saved analysis by a click, then gone from the suggestions (its id the suggestion's), back if the analysis is deleted.
 */

/** A suggestion: its key (the saved analysis's id after it), its name, the segment it looks at, and its link. */
export interface AnalysisSuggestion {
  key: string;
  /** shown with t() */
  name: string;
  /** what it shows, shown with t() */
  about: string;
  segmentId: string;
  query: string;
}

/** The id a suggestion's analysis is saved under: the suggestion is not offered while it is there. */
// i18n-ignore: an id, never shown
export const suggestionId = (key: string) => `an-s-${key}`;

interface Template {
  key: string;
  name: string;
  about: string;
  /** a field of the efforts' context whose values make the series: offered only for a segment of two values or more */
  field?: ContextField;
  /** the metrics it takes, the first the segment holds being used where one is (a field's distribution) */
  metrics: string[];
  /** the views it makes sense in (views=), the others greyed out */
  views: string;
  /** its link, given the metrics the segment holds */
  link: (has: string[]) => Record<string, string> | null;
}

const first = (has: string[], ...keys: string[]) => keys.find((k) => has.includes(k)) ?? null;
const shown = (has: string[], ...keys: string[]) => keys.filter((k) => has.includes(k));

const TEMPLATES: Template[] = [
  {
    key: 'shoes', views: 'time,dist', name: msg('Compare shoes'), about: msg('Ground contact, cadence or pace of each pair of shoes, side by side'), field: 'shoes',
    metrics: ['groundContactTime', 'cadence', 'stepLength', 'speed'],
    link: (has) => { const dx = first(has, 'groundContactTime', 'cadence', 'speed'); return dx ? { v: 'dist', dx, m: shown(has, 'groundContactTime', 'cadence', 'stepLength').join(',') || dx, series: 'shoes' } : null; },
  },
  {
    key: 'sensor', views: 'time,dist', name: msg('Compare heart rate sensors'), about: msg('The heart rate each sensor read on the same efforts'), field: 'heartRateSource',
    metrics: ['heartRate'],
    link: (has) => (has.includes('heartRate') ? { v: 'dist', dx: 'heartRate', m: 'heartRate', series: 'heartRateSource' } : null),
  },
  {
    key: 'watch', views: 'time,dist', name: msg('Compare watches'), about: msg('The pace and cadence each watch recorded'), field: 'device',
    metrics: ['speed', 'cadence'],
    link: (has) => { const dx = first(has, 'speed', 'cadence'); return dx ? { v: 'dist', dx, m: dx, series: 'device' } : null; },
  },
  {
    key: 'workouts', views: 'dist,rel', name: msg('Compare workout types'), about: msg('Pace against heart rate in each type of workout'), field: 'workoutType',
    metrics: ['heartRate', 'speed'],
    link: (has) => (has.includes('heartRate') && has.includes('speed') ? { v: 'rel', rx: 'heartRate', ry: 'speed', m: 'speed', series: 'workoutType' } : null),
  },
  {
    key: 'fitness', views: 'time', name: msg('Fitness month by month'), about: msg('Efficiency and heart rate at the same pace, a point a month'),
    metrics: ['efficiency', 'heartRate'],
    link: (has) => { const m = shown(has, 'efficiency', 'heartRate'); return m.length ? { m: m.join(','), agg: 'month' } : null; },
  },
  {
    key: 'form', views: 'time,dist', name: msg('Running form week by week'), about: msg('Cadence, ground contact and step length at the same pace, a point a week'),
    metrics: ['cadence', 'groundContactTime', 'stepLength', 'verticalOscillation'],
    link: (has) => { const m = shown(has, 'cadence', 'groundContactTime', 'stepLength', 'verticalOscillation'); return m.length ? { m: m.join(','), agg: 'week' } : null; },
  },
  {
    key: 'pace-hr', views: 'rel', name: msg('Pace against heart rate'), about: msg('How fast you run at each heart rate, every effort a point'),
    metrics: ['heartRate', 'speed'],
    link: (has) => (has.includes('heartRate') && has.includes('speed') ? { v: 'rel', rx: 'heartRate', ry: 'speed', m: 'speed' } : null),
  },
];

/**
 * The analyses to offer for the runner's segments: each template on the segment of the most efforts it suits (of two values or
 * more of its field, holding its metrics), none under 3 efforts; those already saved left out.
 */
export function suggestAnalyses(instances: BlockInstance[], segmentIds: string[], savedIds: string[]): AnalysisSuggestion[] {
  const bySegment = new Map<string, BlockInstance[]>();
  for (const i of instances) if (segmentIds.includes(i.definitionId)) bySegment.set(i.definitionId, [...(bySegment.get(i.definitionId) ?? []), i]);
  // The segments, most efforts first.
  const segments = [...bySegment.entries()].filter(([, es]) => es.length >= 3).sort((a, b) => b[1].length - a[1].length);
  const out: AnalysisSuggestion[] = [];
  for (const tp of TEMPLATES) {
    if (savedIds.includes(suggestionId(tp.key))) continue;
    for (const [id, es] of segments) {
      if (tp.field && new Set(es.map((i) => fieldValue(tp.field!, i)).filter(Boolean)).size < 2) continue;
      const has = tp.metrics.filter((m) => es.some((i) => valueOf(i, m) !== null));
      const link = tp.link(has);
      if (!link) continue;
      const q = new URLSearchParams({ items: formatItems([{ kind: 'block', id, slot: 0 }]), ...link, ...(tp.field ? { si: id } : {}), views: tp.views });
      out.push({ key: tp.key, name: tp.name, about: tp.about, segmentId: id, query: q.toString() });
      break;
    }
  }
  return out;
}
