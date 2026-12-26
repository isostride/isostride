'use client';

import { useEffect } from 'react';

/** The forms with something typed and not saved yet. */
const unsaved = new Set<symbol>();
export const anyUnsaved = () => unsaved.size > 0;

/**
 * Holds the redrawing for another program's change (watchOutside) while a form of the screen has something not saved, the
 * focus in it or not: the screen is opened anew then, and what was typed was lost without a word.
 */
export function useUnsaved(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const form = Symbol();
    unsaved.add(form);
    return () => { unsaved.delete(form); };
  }, [dirty]);
}
