'use client';

import { useEffect } from 'react';

/**
 * The Data screen's first address (in Polish the address was still /folder, the runner
 * noticed), then /data, now the first tab of Settings (moved there whole, as the runner asked): a link kept from then opens Settings, on that tab.
 */
export default function FolderMoved() {
  useEffect(() => { window.location.replace('/settings'); }, []);
  return null;
}
