'use client';

import { browserName, useFolder } from '@/lib/client';
import { t } from '@isostride/core/i18n';
import { LibraryPicker } from './LibraryPicker';
import { SETUP_CONTINUE } from './SetupSteps';

/**
 * The Welcome screen where the browser cannot open a folder of the disk (Safari, Firefox, an iPhone): the
 * runner's FIT files copied into this browser instead (lib/client/library), said plainly where they will be
 * kept and what that means, before anything is copied.
 */
export function WelcomeLibrary() {
  const { addFiles } = useFolder();
  const browser = browserName() || t('this browser');
  return (
    <>
      <h2>{t('Keep your runs in this browser')}</h2>
      <p>{t('{browser} cannot open a folder on your disk, so IsoStride copies your FIT files into its own storage here, in {browser}. Nothing leaves this device.', { browser })}</p>
      <div className="banner warn data-place-note">
        <span aria-hidden="true">ⓘ</span>
        <span><b>{t('Where your data will be:')}</b> {t('in {browser} on this device only, not in a folder you can open. Clearing the site data of {browser} removes them; your FIT files stay where they are, and can be added again.', { browser })}</span>
      </div>
      <LibraryPicker primary onFiles={async (files) => {
        try { sessionStorage.setItem(SETUP_CONTINUE, '1'); } catch { /* the wizard opens by its own rule */ }
        await addFiles(files);
      }} />
      <p className="muted small">{t('In Chrome, Edge or Opera on a computer, IsoStride can work on a folder on your disk instead.')}</p>
    </>
  );
}
