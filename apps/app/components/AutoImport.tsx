'use client';

import { useEffect, useState } from 'react';
import { runInWorker, useOpenFolder, watchJob } from '@/lib/client';
import { MOTION_CHANGED, PATHS, filesToImport, readJson } from '@isostride/core/fs';
import { t, tn } from '@isostride/core/i18n';
import { summariesCurrent } from '@isostride/core/load';
import { logLacking } from '@isostride/core/settings';
import type { DataFolder } from '@isostride/core/fs';
import type { RunsIndex } from '@isostride/core/kernel';
import { AddedRuns } from './AddedRuns';
import { tellOtherTabs } from './dataVersion';
import { onNotice, type Notice } from './notify';

/** The least time between two looks at the folder, ms: focus and visibility often come together. */
const SETTLE = 2000;
/** The least time from a change of an analysed video to its values in the run, ms: saving one tells of several. */
const VIDEOS_SETTLE = 300;
/** How long a notice stays, ms (about 5 seconds is enough, with a dismiss); × closes it before. */
const NOTICE = 5000;

/**
 * What the analysed videos measured, put into the runs they were recorded in (requirement "A video is a sensor of its run"),
 * where some run holds other videos than it should. The code of Motion is fetched only for a folder with videos.
 */
async function videosIntoRuns(folder: DataFolder, handle: FileSystemDirectoryHandle): Promise<void> {
  const [dirs, index] = await Promise.all([folder.list(PATHS.motion), readJson<RunsIndex>(folder, PATHS.runsIndex)]);
  const rows = index?.runs ?? [];
  if (!rows.length || (!dirs.length && !rows.some((r) => r.videos))) return;
  if (!await (await import('@isostride/core/motion')).videosLacking(folder, rows)) return;
  await runInWorker('videos', handle);
  tellOtherTabs();
}

/**
 * Every run of the folder imported by itself (requirements "New runs imported by themselves" and
 * "Import folder" replaced: no Import folder button, the app takes every file of the folder by
 * itself): when the app opens on a folder, all its FIT files no import has seen
 * (every one, the first time) and those an import failed on; whenever its window comes back into view,
 * the files no import has seen. In the Processing Worker; only the files to import are read. Returns
 * the notice to show, for a few seconds.
 */
function useAutoImport(): { notice: Notice | null; folder: DataFolder; dismiss: () => void } {
  const { folder, handle } = useOpenFolder();
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    let alive = true;
    let busy = false;
    // A job running now (an import the runner started, a recompute): the look waits until it ends.
    let running = false;
    const jobRunning = () => running;
    let last = 0;
    /**
     * Until the first look since the app opened on the folder has done its work: the data built by an older
     * version rebuilt, the files an import failed on tried again, an import cut off finished, the load
     * summaries of an older version made again. A look that could not (a job was running, the folder could
     * not be read) leaves it standing, and the next one opens the folder again: before, it was given up for
     * the whole session, and a screen that started a job as it opened kept the rebuild from ever running
     * (a review found it).
     */
    let first = true;
    const look = async () => {
      if (busy || document.visibilityState !== 'visible' || Date.now() - last < SETTLE || jobRunning()) return;
      busy = true;
      last = Date.now();
      const opening = first;
      try {
        // Data built by an older algorithm, when the app opens: rebuilt at once, by itself (requirement
        // "Offer recompute on mismatch": the recompute after a change of algorithm runs by itself).
        const files = await filesToImport(folder);
        let rebuilt = false;
        if (opening && files.outdated) {
          if (jobRunning()) return;
          const done = await runInWorker('recompute', handle, undefined, { ifOutdated: true });
          rebuilt = true;
          // Another tab had rebuilt it meanwhile: nothing to say.
          if (alive && done.rebuilt !== false) setNotice({ text: tn(done.imported, 'Rebuilt {n} run for this version of the app.', 'Rebuilt {n} runs for this version of the app.'), ids: [] });
        }
        // After a recompute the folder is looked at again: it read every file there was.
        const now = rebuilt ? await filesToImport(folder) : files;
        if (now.unseen.length || now.pending || (opening && now.failed.length)) {
          if (jobRunning()) return;
          const done = await runInWorker('import', handle);
          if (alive && done.imported) setNotice({ text: tn(done.imported, 'Imported {n} new run from the folder.', 'Imported {n} new runs from the folder.'), ids: done.runIds ?? [] });
        } else if (opening && !rebuilt) {
          // The load summaries of an older version (an import makes them again by itself): the Dashboard's
          // model tiles and a run's D′ balance read them without going through Performance.
          // So are the Log's values on each run's day: an index of an older version lacks them while the Log has entries.
          const [index, sums] = await Promise.all([readJson<{ runs: { measured?: unknown }[] }>(folder, PATHS.runsIndex), readJson<{ version?: number; algorithmVersion?: number }>(folder, PATHS.loadSummaries)]);
          if (index?.runs.length && (!summariesCurrent(sums) || await logLacking(folder, index.runs))) {
            if (jobRunning()) return;
            await runInWorker('context', handle);
          }
          await videosIntoRuns(folder, handle);
        }
        first = false;
      } catch {
        // The folder could not be read now (permission, a file being written): the next look tries again.
      } finally {
        busy = false;
      }
    };
    // When the job that kept the opening look from its work ends, the look is taken again at once.
    const unwatch = watchJob((j) => {
      running = j !== null;
      if (!running && first && alive) { last = 0; void look(); }
    });
    look();
    let settling: ReturnType<typeof setTimeout> | undefined;
    const videos = () => {
      clearTimeout(settling);
      // One that could not be written now is when the app opens again
      settling = setTimeout(() => { videosIntoRuns(folder, handle).catch(() => undefined); }, VIDEOS_SETTLE);
    };
    window.addEventListener(MOTION_CHANGED, videos);
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
    return () => {
      alive = false;
      clearTimeout(settling);
      window.removeEventListener(MOTION_CHANGED, videos);
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('focus', look);
      unwatch();
    };
  }, [folder, handle]);
  // The notices of the screens (a recompute, COROS), shown the same way (components/notify).
  useEffect(() => onNotice(setNotice), []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), NOTICE);
    return () => clearTimeout(t);
  }, [notice]);
  return { notice, folder, dismiss: () => setNotice(null) };
}


/**
 * The notices of the app at the bottom right, for 5 s (× closes one before): the runs imported by themselves (requirement
 * "New runs imported by themselves": the folder is looked at when the app opens and whenever its
 * window comes back into view), and what a screen's job did (components/notify). The live region is
 * always there, so that a screen reader announces a notice when it appears.
 */
export function AutoImport() {
  const { notice, folder, dismiss } = useAutoImport();
  return (
    <div className="toast-region" aria-live="polite">
      {notice && (
        <div className="toast">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M5 20h14" /></svg>
          <div className="toast-body">
            {notice.text}
            <AddedRuns folder={folder} ids={notice.ids ?? []} />
          </div>
          {notice.undo && <button type="button" className="btn sm toast-undo" onClick={() => { notice.undo!(); dismiss(); }}>{t('Undo')}</button>}
          <button type="button" className="toast-close" onClick={dismiss} aria-label={t('Close')} title={t('Close')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}
    </div>
  );
}
