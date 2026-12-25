'use client';

import { useEffect, useState } from 'react';
import { useFolder, watchJob } from '@/lib/client';

/** Between the tabs: the values of a video are in the runs. The tab that did not write them finds nothing left to do. */
const RUNS_CHANGED = 'isostride-runs'; // i18n-ignore: a channel's name
export function tellOtherTabs(): void {
  const channel = new BroadcastChannel(RUNS_CHANGED);
  channel.postMessage('changed');
  channel.close();
}

/**
 * A number raised each time an import, a recompute or a finding of the segments' efforts ends, wherever
 * it was started (one the app started by itself included: requirement "New runs imported by themselves"):
 * a screen that reads the runs on its own reads them again when it changes. The segments' (blocks) too: a
 * segment saved and Compare opened before its efforts are found shows them once they are
 * (10-minute segments just made showed nothing in Compare's series). The videos' too: their values
 * are in the runs' files then (core/pipeline refreshVideos), written by another tab as well (tellOtherTabs). And when another program changed the
 * folder (the MCP server).
 */
export function useDataVersion(): number {
  const [version, setVersion] = useState(0);
  const { outside } = useFolder();
  useEffect(() => {
    let was: string | null = null;
    const channel = new BroadcastChannel(RUNS_CHANGED);
    channel.onmessage = () => setVersion((v) => v + 1);
    const unwatch = watchJob((j) => {
      const now = j && (j.job === 'import' || j.job === 'recompute' || j.job === 'blocks' || j.job === 'videos' || j.job === 'demo') ? j.job : null;
      // Ended, whatever runs after it (a read of Compare started meanwhile is no reason to wait), or given way to
      // another one still running: a segment's efforts found while the demo's history is made for minutes.
      if (was && now !== was) setVersion((v) => v + 1);
      was = now;
    });
    return () => { unwatch(); channel.close(); };
  }, []);
  return version + outside;
}
