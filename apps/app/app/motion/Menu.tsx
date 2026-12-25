import { useEffect, useRef } from 'react';

/** A button with a list under it. Closes on a press outside, on Escape, and when a button of the list is pressed. */
export function Menu({ className, title, children }: { className: string; title: React.ReactNode; children: React.ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // Not on blur: a click on a label, or on a button in Safari, first takes the focus to nowhere
    const outside = (e: Event) => { if (menu.current?.open && !menu.current.contains(e.target as Node)) menu.current.open = false; };
    addEventListener('pointerdown', outside);
    addEventListener('focusin', outside);
    return () => { removeEventListener('pointerdown', outside); removeEventListener('focusin', outside); };
  }, []);
  return (
    <details className="menu" ref={menu}
      onKeyDown={e => { if (e.key === 'Escape' && menu.current!.open) { menu.current!.open = false; menu.current!.querySelector('summary')!.focus(); } }}>
      <summary className={className}>{title}</summary>
      <div className="menu-list" onClick={e => { if ((e.target as HTMLElement).closest('button')) menu.current!.open = false; }}>{children}</div>
    </details>
  );
}
