import { readOutside, type BrowserFolder } from '@isostride/core/fs';
import { anyUnsaved } from './unsaved';

/** How often the app looks whether another program changed the folder, ms, while it is in sight. */
const LOOK_EVERY = 2000;

/** Whether the runner is in the middle of something a redrawn screen would take from them: a window open, a field being typed in, a form not saved. */
function busy(): boolean {
  const at = document.activeElement;
  return anyUnsaved() || !!document.querySelector('[role="dialog"], [role="alertdialog"]') || (at instanceof HTMLElement && at.matches('input:not([type="checkbox"], [type="radio"], [type="button"]), textarea, select, [contenteditable="true"]'));
}

/**
 * Looks at the marker the MCP server leaves after each of its changes (core/fs/shared): a new one, and what was read is
 * forgotten at once and `onChange` called as soon as the runner is not in the middle of something. Looked at every two
 * seconds while the app is in sight, and at once when it comes back to sight. Returns the end of the watch.
 */
export function watchOutside(folder: BrowserFolder, onChange: () => void): () => void {
  let seen: string | null | undefined;
  let waiting = false;
  let looking = false;
  let live = true;
  const look = async () => {
    if (looking || document.visibilityState !== 'visible') return;
    looking = true;
    try {
      const now = await readOutside(folder);
      if (!live) return;
      if (seen !== undefined && now !== seen) { folder.forgetAll(); waiting = true; }
      seen = now;
      if (waiting && !busy()) { waiting = false; onChange(); }
    } catch { /* the folder is away for a moment: the next look tells */ } finally { looking = false; }
  };
  void look();
  const timer = setInterval(() => void look(), LOOK_EVERY);
  const back = () => void look();
  document.addEventListener('visibilitychange', back);
  window.addEventListener('focus', back);
  return () => { live = false; clearInterval(timer); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
}
