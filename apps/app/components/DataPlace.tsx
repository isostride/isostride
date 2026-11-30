'use client';

import Link from 'next/link';
import { browserName } from '@/lib/client';
import { t } from '@/lib/i18n';

/**
 * Where the data are, said on every screen (the runner's request of 30 Nov 2026: "chce abys za kazdym razem
 * informowal gdzie leza dane"): the folder of the disk by its name, the library in this browser, or the
 * demo's; in the side menu right over Settings, which stays at its very bottom, and in the top bar on a phone. It leads to the Data tab of Settings.
 */
/** top: the one in a phone's top bar (hidden in the side menu), else the one over Settings (hidden on a phone). */
export function DataPlace({ name, demo, library, top = false }: { name: string; demo: boolean; library: boolean; top?: boolean }) {
  const named = browserName();
  const browser = named || t('this browser');
  const [place, where, said] = demo
    ? [t('Demo'), t('in {browser}', { browser }), t('The demo’s data are generated and kept in {browser} on this device.', { browser })]
    : library
      ? [named ? t('In {browser}', { browser }) : t('In this browser'), t('on this device only'), t('Your data are kept in {browser} on this device only, not in a folder: clearing its site data removes them.', { browser })]
      : [name, t('folder on this computer'), t('Your data are in the folder {name} on this computer, with IsoStride’s own files in its .isostride subfolder.', { name })];
  return (
    // Named by what it shows (the place), the whole sentence its title; the Data tab named in the link, apart from the menu's Settings.
    <Link href="/settings?tab=data" className={`data-place ${top ? 'data-place-top' : 'data-place-menu'} ${library ? 'in-browser' : ''}`} title={said}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
        {library || demo
          ? <><rect x="3" y="4" width="18" height="14" rx="2" /><path d="M3 8h18M8 21h8" /></>
          : <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />}
      </svg>
      <span className="label data-place-text">
        <small>{t('Your data')}</small>
        <b>{place}</b>
        <small className="data-place-where">{where}</small>
      </span>
    </Link>
  );
}
