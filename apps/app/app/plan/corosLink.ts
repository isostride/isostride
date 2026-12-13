'use client';

import { getValue, setValue } from '@/lib/client';
import { APP_VERSION } from '@isostride/core/kernel';
import { COROS_KEY, CorosMcp, corosFailure, type CallTool, type CorosConnection, type PlanImportReport } from '@isostride/core/coros';
import { t, tn } from '@isostride/core/i18n';

/** COROS's tools with the account connected in this browser (Settings, Data), or null when none is. */
export async function corosCall(): Promise<CallTool | null> {
  const conn = await getValue<CorosConnection | null>(COROS_KEY).catch(() => null);
  if (!conn) return null;
  return new CorosMcp(conn, async (c) => { await setValue(COROS_KEY, c); }, fetch, APP_VERSION).call;
}

/** Runs a task with COROS's tools: what it did in words, or why it could not (COROS not connected, a failure). */
export async function withCoros(task: (call: CallTool) => Promise<string>): Promise<string> {
  try {
    const call = await corosCall();
    if (!call) return t('Connect COROS in Settings, Data, first.');
    return await task(call);
  } catch (e) {
    return corosFailure(e);
  }
}

/** What an import did, in one line; what it kept for the runner to choose is under it on the screen. */
export function importText(r: PlanImportReport): string {
  const parts = [t('From COROS: {scheduled} on the calendar, {library} in the library, {plans} plans.', { scheduled: r.scheduled, library: r.library, plans: r.plans })];
  if (r.kept) parts.push(tn(r.kept, '{n} changed here kept as it is here.', '{n} changed here kept as they are here.'));
  if (r.conflicts.length) parts.push(tn(r.conflicts.length, '{n} of them changed on COROS too: choose below.', '{n} of them changed on COROS too: choose below.'));
  if (r.removed) parts.push(tn(r.removed, '{n} gone from COROS removed.', '{n} gone from COROS removed.'));
  if (r.stopped) parts.push(t('Stopped by COROS: {detail}', { detail: r.stopped }));
  return parts.join(' ');
}
