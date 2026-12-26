import { useEffect, useState } from 'react';
import { type Analysis, type FileKind, findSummary, getAnalysis, getFile, onChange, type Summary } from '@isostride/core/motion';
import { usePlace } from './place';

export interface Loaded { summary: Summary; analysis: Analysis; video?: File; depth?: File; strobe?: File }
export type Found = Loaded | 'gone' | 'unreadable' | { damaged: Summary };
export const isLoaded = (found: Found | null): found is Loaded => !!found && typeof found === 'object' && 'analysis' in found;

/** One analysis with its files, read again as it changes. Null until it is read, and without an id. */
export function useLoaded(id: string | null): Found | null {
  const place = usePlace();
  const [kept, setKept] = useState<{ id: string; found: Found } | null>(null);
  useEffect(() => {
    if (id === null) return;
    let now = true;
    const set = (found: (before: Found | null) => Found) => { if (now) setKept(k => ({ id, found: found(k?.id === id ? k.found : null) })); };
    const load = async () => {
      const summary = await findSummary(place, id);
      // i18n-ignore: a state, not a text
      if (!summary) return set(() => 'gone');
      if (summary.damaged) return set(() => ({ damaged: summary }));
      // One file cut off or removed by hand leaves the rest of the analysis shown
      const unlessLost = <T,>(read: Promise<T>) => read.catch((error: unknown) => { console.error(error); return undefined; });
      const file = (kind: FileKind) => unlessLost(getFile(place, id, kind));
      const [analysis, video, depth, strobe] = await Promise.all([unlessLost(getAnalysis(place, id)), file('video'), file('depth'), file('strobe')]);
      if (!analysis) return set(() => ({ damaged: summary }));
      // The same file read again would be another blob, and the player would start anew; one written anew is no longer read by its old blob
      const same = (before: File | undefined, read: File | undefined) => before?.size === read?.size && before?.lastModified === read?.lastModified ? before : read;
      set(b => isLoaded(b) ? { summary, analysis, video: same(b.video, video), depth: same(b.depth, depth), strobe: same(b.strobe, strobe) }
        : { summary, analysis, video, depth, strobe });
    };
    // i18n-ignore: a state, not a text
    void load().catch(() => set(() => 'unreadable'));
    const off = onChange(() => void load().catch(() => {}));
    return () => { now = false; off(); };
  }, [id, place]);
  return kept?.id === id ? kept.found : null;
}
