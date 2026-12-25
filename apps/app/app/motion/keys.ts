import { useCallback, useEffect } from 'react';
import type { ChartsData } from '@isostride/core/motion';
import { landingFrom, type Playhead } from './timeline';

/** The arrows go to the next frame, with Shift to the next landing; Space plays, where there is a video. */
export function useKeys({ step, land, toggle }: { step: (by: number) => void; land: (direction: 1 | -1) => void; toggle?: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || on.closest('input:not([type=range]), select, textarea, dialog, [contenteditable]')) return;
      // They have their own use for the key; the timeline has none for Shift
      if (e.key === ' ' ? on.closest('button, a, summary') : on.closest('input') && !(e.shiftKey && on.closest('.scrubber'))) return;
      const table = on.closest('.table-wrap');
      if (table && table.scrollWidth > table.clientWidth) return;   // the arrows scroll it
      if (e.key === ' ' && toggle) toggle();
      else if (e.key === 'ArrowRight') { if (e.shiftKey) land(1); else step(1); }
      else if (e.key === 'ArrowLeft') { if (e.shiftKey) land(-1); else step(-1); }
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [toggle, land, step]);
}

/** The charts moved through by the keys where there is no video, and so no player. */
export function KeysAlone({ data, playhead }: { data: ChartsData; playhead: Playhead }) {
  const step = useCallback((by: number) => playhead.go(Math.min(Math.max(playhead.row + by, 0), data.rows.length - 1)), [data, playhead]);
  const land = useCallback((direction: 1 | -1) => { const to = landingFrom(data, playhead.row, direction); if (to !== null) playhead.go(to); }, [data, playhead]);
  useKeys({ step, land });
  return null;
}
