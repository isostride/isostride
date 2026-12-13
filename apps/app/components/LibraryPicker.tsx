'use client';

import { useRef, useState } from 'react';
import { failureOf, fitOnly } from '@/lib/client';
import { t } from '@isostride/core/i18n';

/**
 * The two ways to hand FIT files to the library in the browser (lib/client/library), where the browser cannot
 * open a folder of the disk: some files, or a whole folder (its FIT files, those of its subfolders too). The
 * browser only reads what is picked; `onFiles` copies it. While it copies, the buttons wait.
 */
export function LibraryPicker({ onFiles, primary = false }: { onFiles: (files: File[]) => Promise<void>; primary?: boolean }) {
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [none, setNone] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const take = async (input: HTMLInputElement) => {
    const picked = fitOnly(input.files ?? []);
    input.value = '';
    setNone(picked.length === 0);
    setFailed(null);
    if (!picked.length) return;
    setBusy(true);
    // A private window, or a disk full, gives the page no storage of its own: said, not left without a word.
    try { await onFiles(picked); } catch (e) { setFailed(failureOf(e)); } finally { setBusy(false); }
  };
  return (
    <div className="library-picker">
      <input ref={files} type="file" accept=".fit,.FIT" multiple hidden aria-label={t('FIT files')} onChange={(e) => { void take(e.currentTarget); }} />
      {/* webkitdirectory: a whole folder, in Safari and Firefox as in Chrome. */}
      <input ref={folder} type="file" multiple hidden aria-label={t('A folder of FIT files')} {...{ webkitdirectory: '' }} onChange={(e) => { void take(e.currentTarget); }} />
      <button type="button" className={`btn ${primary ? 'primary' : ''}`} disabled={busy} onClick={() => folder.current?.click()}>{t('Add a folder of FIT files…')}</button>
      <button type="button" className="btn" disabled={busy} onClick={() => files.current?.click()}>{t('Add FIT files…')}</button>
      {busy && <p className="muted small" role="status">{t('Copying the files into this browser…')}</p>}
      {none && !busy && <p className="muted small" role="status">{t('No FIT file among those picked.')}</p>}
      {failed && !busy && <div className="banner err" role="alert"><span>⚠</span><span>{t('The files could not be copied into this browser: its storage is full or not available (a private window keeps none).')}<small className="failure-reason">{failed}</small></span></div>}
    </div>
  );
}
