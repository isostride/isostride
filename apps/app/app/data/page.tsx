'use client';

import { useEffect } from 'react';

/**
 * The Data screen's address before it became the first tab of Settings (the runner
 * found a Data menu under the Log pointless and asked to move it whole into Settings as its first
 * tab): a link kept from then opens Settings, on that tab.
 */
export default function DataMoved() {
  useEffect(() => { window.location.replace('/settings'); }, []);
  return null;
}
