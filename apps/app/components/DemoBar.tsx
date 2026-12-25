'use client';

import { useFolder, useOpenFolder } from '@/lib/client';
import { number, t } from '@isostride/core/i18n';
import { countAnalyses } from '@isostride/core/motion';
import { useConfirm } from './ConfirmDialog';

/**
 * The demo said on every screen (not hiding that it is not a real runner): the data are a sample runner's, with the way out to the visitor's own; while the earlier
 * history is still being made behind the app, how far it is.
 */
export function DemoBar() {
  const { demoHistory, leaveDemo } = useFolder(), { folder } = useOpenFolder();
  const [dialog, confirm] = useConfirm();
  // The demo's folder is removed with all in it, and a visitor's own video analysed there would go without a word
  const leave = async () => {
    const mine = await countAnalyses(folder).catch(() => 0);
    if (!mine || await confirm({
      title: t('Leave the demo?'), message: t('The videos you analysed in the demo are deleted with it. The files you chose stay where they are.'),
      confirm: t('Leave and delete'), danger: true,
    })) await leaveDemo();
  };
  return (
    <aside className="demo-bar" aria-label={t('Demo data')}>
      <span className="demo-chip">{t('Demo')}</span>
      {/* On a phone the first words alone: the bar stays one or two lines. With no room in the browser for the two years, what there is said. */}
      <span className="demo-text"><b>{t('A sample runner.')}</b> <span className="demo-more">{demoHistory === 'short' ? t('The last months of training, generated in your browser: it has too little room for the two years. Nobody’s real data.') : t('Two years of training, generated in your browser. Nobody’s real data.')}</span></span>
      {demoHistory && demoHistory !== 'short' && demoHistory.total > 0 && (
        // On a phone the share alone: the bar stays one line, and the screen under it does not move when the history is in.
        <span className="demo-history tnum" role="status"><span className="demo-history-what">{t('Adding the earlier history')} · </span>{t('{percent} %', { percent: number(Math.floor((100 * demoHistory.done) / demoHistory.total)) })}</span>
      )}
      <button type="button" className="btn sm" onClick={() => { void leave(); }}>{t('Use your own data')}</button>
      {dialog}
    </aside>
  );
}
