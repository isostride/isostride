'use client';

import { eager } from './eager';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Fragment, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useFolder, useLocale, useNarrowMenu, useStartLocale, useTheme } from '@/lib/client';
import { msg, t } from '@isostride/core/i18n';
import { APP_COMMIT, APP_VERSION, versionLabel } from '@isostride/core/kernel';
import { DataPlace } from './DataPlace';
import { Logo } from './Logo';
import { Welcome } from './Welcome';
import { CommandPalette } from './CommandPalette';
import { notify } from './notify';
import { recordAddress } from './screenTrail';

/** The automatic import, loaded after the screen: it waits for the folder anyway (requirement "New runs imported by themselves"). */
const AutoImport = eager(() => import('./AutoImport').then((m) => m.AutoImport));
/** The facts of the side menu and this week's running: loaded after the screen. */
const SidebarFacts = eager(() => import('./SidebarFacts').then((m) => m.SidebarFacts));
/** Whether the setup wizard opens by itself: looked at after the screen shows, so no screen's script grows. */
const SetupGate = eager(() => import('./SetupGate').then((m) => m.SetupGate));
/** The bar that says the data are the demo's: loaded when the app is on the demo, its place held meanwhile. */
const DemoBar = eager(() => import('./DemoBar').then((m) => m.DemoBar), () => <aside className="demo-bar" aria-hidden="true" />);
/** The splash the logo opens: loaded when it is opened, so no screen's script grows. */
const AboutSplash = eager(() => import('./AboutSplash').then((m) => m.AboutSplash));

/**
 * Back and forward through the screens seen in this tab (back and forward buttons), each usable only when the browser can go that way (the Navigation API, in the
 * Chromium browsers the app runs in; without it both stay usable).
 */
function HistoryNav() {
  const [can, setCan] = useState({ back: true, forward: true });
  useEffect(() => {
    const nav = (window as unknown as { navigation?: EventTarget & { canGoBack: boolean; canGoForward: boolean } }).navigation;
    if (!nav) return;
    const read = () => setCan({ back: nav.canGoBack, forward: nav.canGoForward });
    // The router changes the history inside its insertion effect, where no state may be set: the
    // change is read once that is over.
    let pending = 0;
    const later = () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(read); };
    read();
    nav.addEventListener('currententrychange', later);
    return () => { cancelAnimationFrame(pending); nav.removeEventListener('currententrychange', later); };
  }, []);
  return (
    <div className="history-nav" role="group" aria-label={t('History')}>
      <button type="button" aria-label={t('Back')} title={t('Back')} disabled={!can.back} onClick={() => history.back()}><Icon d={ICONS.back} size={16} /></button>
      <button type="button" aria-label={t('Forward')} title={t('Forward')} disabled={!can.forward} onClick={() => history.forward()}><Icon d={ICONS.forward} size={16} /></button>
    </div>
  );
}


/** A 20px stroked icon; the paths are drawn on a 24-unit grid. */
function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.split('|').map((p, i) => <path key={i} d={p} />)}
    </svg>
  );
}

const ICONS = {
  dashboard: 'M3 3h8v10H3z|M13 3h8v6h-8z|M13 11h8v10h-8z|M3 15h8v6H3z',
  runs: 'M3 12h4l3-8 4 16 3-8h4',
  plan: 'M4 5h16v15H4z|M4 10h16|M9 3v4|M15 3v4|M8 14h3|M13 14h3',
  workouts: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z|M12 9v4l2.5 2|M10 2h4|M12 2v3',
  analysis: 'M3 17l6-6 4 4 8-8|M14 7h7v7',
  periods: 'M3 3v18h18|M7 16v-4|M11 16V8|M15 16v-6|M19 16V5',
  blocks: 'M4 4h7v7H4z|M13 4h7v7h-7z|M4 13h7v7H4z|M13 13h7v7h-7z',
  ask: 'M21 12a8 8 0 0 1-11.6 7.2L4 21l1.8-5.4A8 8 0 1 1 21 12z|M9.5 9.5a2.5 2.5 0 0 1 5 .5c0 1.5-2.5 2-2.5 3.5|M12 17h.01',
  performance: 'M3.5 18a9 9 0 1 1 17 0|M12 14l4-4|M12 14h.01',
  motion: 'M14 4.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0z|M6 11l3-3 4 .5-2 5 3.5 2.5L13 21|M11 13.5L9 17H5|M13 8.5l2 3h3.5',
  settings: 'M4 21v-7|M4 10V3|M12 21v-9|M12 8V3|M20 21v-5|M20 12V3|M1 14h6|M9 8h6|M17 16h6',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z|M21 21l-4.3-4.3',
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  more: 'M4 12a1 1 0 1 0 2 0 1 1 0 0 0-2 0z|M11 12a1 1 0 1 0 2 0 1 1 0 0 0-2 0z|M18 12a1 1 0 1 0 2 0 1 1 0 0 0-2 0z',
};

/**
 * The screens of the menu, in its order. On a phone the bar has room for the names of six tabs at a size
 * one can read: those marked `more` open from its last tab, More.
 */
const NAV = [
  { href: '/dashboard', label: msg('Dashboard'), ico: ICONS.dashboard },
  { href: '/', label: msg('Log'), ico: ICONS.runs },
  { href: '/plan', label: msg('Plan'), ico: ICONS.plan },
  // Plan, then its workouts: the workouts moved to the side menu, in that order.
  { href: '/workouts', label: msg('Workouts'), ico: ICONS.workouts, more: true },
  // The segments are a tab of Comparisons, as what the comparisons compare (the runner's choice).
  { href: '/compare', label: msg('Comparisons'), ico: ICONS.analysis, also: ['/segments'], more: true },
  { href: '/statistics', label: msg('Statistics'), ico: ICONS.periods },
  { href: '/performance', label: msg('Fitness'), ico: ICONS.performance },
  // The technique, measured from a video (ADR "Motion inside IsoStride"): after what the runs say of the runner.
  { href: '/motion', label: msg('Motion'), ico: ICONS.motion, more: true },
  // Settings moved to the very bottom of the side menu.
  { href: '/settings', label: msg('Settings'), ico: ICONS.settings, end: true, more: true },
];

/**
 * The last tab of a phone's bar (hidden on a wider screen, where the menu shows every screen): the screens
 * the bar has no room for, in a small sheet over it. Closed by a choice, a touch beside it, or Esc.
 */
function MoreTab({ active }: { active: (href: string) => boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const rest = NAV.filter((n) => 'more' in n);
  return (
    <div ref={box} className="nav-more">
      <button ref={button} type="button" className={`nav-item ${rest.some((n) => active(n.href)) ? 'active' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon d={ICONS.more} />
        <span className="label nav-text"><span>{t('More')}</span></span>
      </button>
      {open && (
        <div className="nav-sheet">
          {rest.map((n) => (
            <Link key={n.href} href={n.href} className={active(n.href) ? 'on' : ''} aria-current={active(n.href) ? 'page' : undefined} onClick={() => setOpen(false)}>
              <Icon d={n.ico} /><span>{t(n.label)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Records each address shown in the tab's trail of screens, for the Run screen's back link. */
function ScreenTrail() {
  const path = usePathname();
  const search = useSearchParams().toString();
  const last = useRef<string | null>(null);
  useEffect(() => {
    const url = `${path}${search ? `?${search}` : ''}`;
    if (url === last.current) return;
    recordAddress(window.sessionStorage, url, last.current);
    last.current = url;
  }, [path, search]);
  return null;
}

/** How long the page keeps its height while a screen drawn again reads its data, ms: the place it was scrolled to stays. */
const HELD = 3000;

/** Says that another program changed the data, and keeps the page's height while the screen is drawn again. */
function useOutsideChange(outside: number, main: RefObject<HTMLDivElement | null>) {
  const height = useRef(0);
  // The height of the screen as it was before the change: taken while it stands, not once it is empty.
  useEffect(() => {
    const el = main.current;
    if (!el) return;
    const seen = new ResizeObserver(() => { if (!el.style.minHeight) height.current = el.offsetHeight; });
    seen.observe(el);
    return () => seen.disconnect();
  });
  useLayoutEffect(() => {
    const el = main.current;
    if (!outside || !el) return;
    el.style.minHeight = `${height.current}px`;
    notify({ text: t('Your data was changed outside the app: shown as it is now.') });
    const done = setTimeout(() => { el.style.minHeight = ''; }, HELD);
    return () => { clearTimeout(done); el.style.minHeight = ''; };
  }, [outside, main]);
}

/**
 * App Shell: the sidebar (folder, search, screens) and the page; the Welcome screen until the data
 * folder is open. On a phone the same elements are laid out by the stylesheet as a slim top bar
 * (logo, search) and a bottom tab bar of the screens, the last of them under More (a responsive layout for mobile devices). The
 * theme and the map background are set in Settings (light or dark, online or offline, moved there);
 * the shell applies the theme. The logo opens a splash: the logo, a short word about the app and its
 * version; the folder, its import and its integrations are the first tab of Settings (the Data menu
 * under the logo made no sense and moved whole under Settings); back and forward sit beside the logo.
 */
export function Shell({ children }: { children: ReactNode }) {
  // The app in its language from the first paint (requirement "Language chosen"); the menu follows a change.
  useStartLocale();
  useLocale();
  const { state, outside } = useFolder();
  const path = usePathname();
  const main = useRef<HTMLDivElement>(null);
  useOutsideChange(outside, main);
  const [collapsed] = useNarrowMenu();
  const [theme, setTheme] = useTheme();
  /** a line of facts under each screen of the menu, by its link */
  const [facts, setFacts] = useState<Record<string, string>>({});
  const [splash, setSplash] = useState(false);
  const closeSplash = useCallback(() => setSplash(false), []);

  const cycleTheme = useCallback(() => setTheme(theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light'), [theme, setTheme]);

  // COROS's sign-in comes back to a window of its own (app/coros), and the old addresses of the Data
  // screen (app/folder, app/data) only lead on to Settings: none needs the folder.
  if (path.startsWith('/coros') || path.startsWith('/folder') || path.startsWith('/data')) return <>{children}</>;
  if (state.status !== 'open') return <Welcome />;

  // A screen is active on its own link and on those of its tabs (Comparisons on /segments).
  const active = (href: string) => (href === '/' ? path === '/' || path.startsWith('/run') : [href, ...(NAV.find((n) => n.href === href && 'also' in n) as { also?: string[] } | undefined)?.also ?? []].some((h) => path.startsWith(h)));
  return (
    <div className={`shell ${collapsed ? 'collapsed' : ''}`}>
      <Suspense fallback={null}><ScreenTrail /></Suspense>
      <aside className="sidebar">
        <div className="brand-row">
          <button type="button" className="brand" aria-haspopup="dialog" aria-expanded={splash} title={t('About IsoStride')} onClick={() => setSplash(true)}>
            <Logo size={36} />
            <span className="label brand-text">
              <span className="brand-name">Iso<i className="brand-dot">Stride</i></span>
              <span className="brand-version" title={APP_COMMIT ? t('Version {version}, commit {commit}', { version: APP_VERSION, commit: APP_COMMIT }) : t('Version {version}', { version: APP_VERSION })}>{versionLabel(APP_VERSION)}</span>
            </span>
          </button>
          <HistoryNav />
        </div>
        <button className="search" onClick={() => window.dispatchEvent(new Event('open-palette'))} title={t('Search runs, segments, screens (⌘K)')}>
          <Icon d={ICONS.search} size={15} />
          <span className="label">{t('Search…')}</span><span className="kbd label">⌘K</span>
        </button>
        {/* Where the data are: on a phone, in the top bar after the search; in the side menu, over Settings (below). */}
        <DataPlace name={state.folder.name} demo={!!state.demo} library={!!state.library} top />
        <nav className="nav" aria-label={t('Screens')}>
          {NAV.map((n) => (
            <Fragment key={n.href}>
            {/* Where the data are, right over Settings, which stays at the very bottom. */}
            {'end' in n && <DataPlace name={state.folder.name} demo={!!state.demo} library={!!state.library} />}
            {/* Named by the screen alone (its facts hidden from the name); the facts describe it. */}
            <Link href={n.href} className={`nav-item ${active(n.href) ? 'active' : ''} ${'end' in n ? 'nav-end' : ''} ${'more' in n ? 'nav-rest' : ''}`} title={t(n.label)} aria-describedby={facts[n.href] ? `nav-sub-${n.label}` : undefined} aria-current={active(n.href) ? 'page' : undefined}>
              <Icon d={n.ico} />
              <span className="label nav-text">
                <span>{t(n.label)}</span>
                {/* Its line held from the start, empty until the facts are read, so the menu never moves (layout shift 0). */}
                <small className="nav-sub" id={`nav-sub-${n.label}`} aria-hidden="true">{facts[n.href] ?? '\u00a0'}</small>
              </span>
            </Link>
            </Fragment>
          ))}
          <MoreTab active={active} />
        </nav>
        <SidebarFacts folder={state.folder} path={path} onFacts={setFacts} />
      </aside>
      <div ref={main} className="main">
        {state.demo && <DemoBar />}
        {/* Changed by another program: the screen is drawn again, so each of its parts reads its files as they are now. */}
        <Fragment key={outside}>{children}</Fragment>
      </div>
      <SetupGate folder={state.folder} demo={!!state.demo} />
      <AutoImport />
      <CommandPalette onTheme={cycleTheme} />
      {splash && <AboutSplash onClose={closeSplash} />}
    </div>
  );
}
