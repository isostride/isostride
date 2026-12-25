import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { useOpenFolder } from '@/lib/client';
import { listAnalyses, onChange, type MotionPlace, type Summary } from '@isostride/core/motion';

/** Where the screen is: the list, a new analysis, or one analysis. */
export type Where = 'list' | 'new' | { id: string };
export const hrefOf = (to: Where) => to === 'list' ? '/motion' : to === 'new' ? '/motion?view=new' : `/motion?id=${encodeURIComponent(to.id)}`;
/** Next reads the address changed this way as its own. */
export const go = (to: Where) => window.history.pushState(null, '', hrefOf(to));
export const To = ({ to, ...more }: { to: Where } & Omit<ComponentProps<typeof Link>, 'href'>) => <Link href={hrefOf(to)} {...more} />;

/** The folder open in the app, as the store of the analyses takes it. */
export function usePlace(): MotionPlace {
  const { folder, handle } = useOpenFolder();
  return useMemo(() => ({ folder, handle }), [folder, handle]);
}

/** Null until the folder is read. */
export function useAnalyses(): Summary[] | null | 'unreadable' {
  const place = usePlace();
  const [list, setList] = useState<Summary[] | null | 'unreadable'>(null);
  const load = useCallback(() => { listAnalyses(place).then(setList, () => setList('unreadable')); }, [place]);
  useEffect(() => { load(); return onChange(load); }, [load]);
  return list;
}

export function PageHead({ eyebrow, title, children }: { eyebrow: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1></div>
      <span className="spacer" />
      {children}
    </div>
  );
}
