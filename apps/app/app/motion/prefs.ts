/** Choices of the Motion screen kept in this browser between visits. */
import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function readPref(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function writePref(key: string, value: string | null) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* private window */ }
  listeners.forEach(l => l());
}
export const usePref = (key: string) => useSyncExternalStore(subscribe, () => readPref(key));
