'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { t } from '@isostride/core/i18n';

/**
 * The former Gear and tags screen (the author asked for settings and gear and
 * tags in separate tabs): gear and tags are tabs of Settings, so its links open there.
 */
export default function GearRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace('/settings?tab=gears'); }, [router]);
  return <div className="page muted">{t('Opening Settings…')}</div>;
}
