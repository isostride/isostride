'use client';

import { useRef } from 'react';
import { useDialogKeys } from './dialogKeys';
import type { PodRun } from '@isostride/core/footpod';
import { t } from '@isostride/core/i18n';
import { PodRunChart } from '../settings/PodRunChart';

/**
 * The foot pod's error against the pace in this run (requirement "Foot pod error by pace of a run"), in a dialog opened
 * from the run's source of pace, so the Run screen keeps its one-screen layout.
 */
export function PodRunDialog({ pod, name, onClose }: { pod: PodRun; name: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useDialogKeys(dialog, close, onClose);
  return (
    <div className="route-expanded-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialog} className="balance-dialog" role="dialog" aria-modal="true" aria-label={t('{pod}: error against the pace', { pod: name })}>
        <div className="route-expanded-head">
          <h2>{t('{pod}: error against the pace', { pod: name })}</h2>
          <button ref={close} type="button" className="btn sm" onClick={onClose}>{t('Close')}</button>
        </div>
        <PodRunChart pod={pod} />
      </div>
    </div>
  );
}
