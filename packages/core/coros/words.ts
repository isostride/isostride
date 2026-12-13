import { msg, t, tn } from '@isostride/core/i18n';
import { sumOf, type Workout } from '@isostride/core/plan';
import { DAY_SHORT, dayText } from '@isostride/core/planner';
import { CorosError } from './oauth';
import type { PlanExportReport, PlanProblem } from './planSync';

/** What came of an exchange with COROS, in words: the app's notices and the MCP server's answers say the same. */

/** A failure in the runner's words, COROS's own detail kept. */
export function corosFailure(e: unknown): string {
  if (e instanceof CorosError) {
    if (e.kind === 'auth') return t('COROS no longer accepts the sign-in: connect again. ({detail})', { detail: e.detail });
    if (e.kind === 'network') return t('COROS could not be reached: {detail}', { detail: e.detail });
    return t('COROS refused: {detail}', { detail: e.detail });
  }
  return e instanceof Error ? e.message : String(e);
}

const dayShort = (day: string) => dayText(day, DAY_SHORT);

/** What an export did, in one line. */
export function exportText(r: PlanExportReport): string {
  const parts: string[] = [];
  if (r.sent) parts.push(tn(r.sent, 'Sent {n} to COROS.', 'Sent {n} to COROS.'));
  if (r.updated) parts.push(tn(r.updated, 'Changed {n} on COROS.', 'Changed {n} on COROS.'));
  for (const m of r.moved) parts.push(t('{name} was put on {to} on COROS: remove the one of {from} in the COROS app (its tools cannot move a workout).', { name: m.name, to: dayShort(m.to), from: dayShort(m.from) }));
  const why: Record<string, string> = {
    sport: t('a sport COROS takes no steps of'), invalid: t('steps COROS would refuse'), past: t('a day gone by'), far: t('more than 90 days ahead'),
    plan: t('of a plan of COROS: change it in the COROS app'), same: t('already on COROS as it is'),
  };
  for (const s of r.skipped) parts.push(t('{name}{day}: not sent, {why}.', { name: s.name, day: s.day ? ` (${dayShort(s.day)})` : '', why: why[s.reason] }));
  if (r.stopped) parts.push(t('Stopped by COROS: {detail}', { detail: r.stopped }));
  return parts.join(' ') || t('Nothing to send.');
}

export const PLAN_PROBLEM_WORDS: Record<PlanProblem, string> = {
  weeks: msg('COROS takes a plan of 4 to 16 weeks.'),
  start: msg('COROS starts a plan today or within 14 days.'),
  lastWeek: msg('COROS needs a workout in the plan’s last week.'),
  invalid: msg('A workout of the plan has steps COROS would refuse.'),
  empty: msg('The plan has no workout from its start.'),
};

/** A plan's state on COROS, by COROS's words for it ("In progress", "Not started", "Completed"); null when it says none. */
export function corosPlanText(status: string | undefined): string | null {
  if (!status) return null;
  if (/progress/i.test(status)) return t('in progress on COROS');
  if (/complete/i.test(status)) return t('done on COROS');
  return t('in the COROS library');
}

/** Where a workout stands with COROS: not there, there as it is, changed here since. */
export type CorosState = 'local' | 'synced' | 'changed';
export const corosState = (w: Workout): CorosState => (!w.coros ? 'local' : sumOf(w) === w.coros.sum ? 'synced' : 'changed'); // i18n-ignore: ids, not texts
export const COROS_STATE_WORDS: Record<CorosState, string> = { local: msg('Not on COROS'), synced: msg('On COROS'), changed: msg('Changed here since COROS') };
