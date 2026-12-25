'use client';

import { useEffect, useState } from 'react';
import { msg, t } from '@isostride/core/i18n';
import { forgetModels, keptModels, type ModelName, MODELS, type MotionSettings } from '@isostride/core/motion';
import { AnalysisForm, RunnerForm, SureForm, validSettings } from '../motion/RunnerForm';
import { keepSettings, keptSettings } from '../motion/settings';
import { usePlace } from '../motion/place';
import { size } from '../motion/text';
import { ScoreCard } from './ScoreCard';
import '../motion/motion.css';

/** What each network is for, in the order they are used. */
const NETWORKS: [ModelName, string][] = [['detector', msg('Finds people in the picture')], ['pose', msg('Finds the joints of the runner')], ['depth', msg('Tells how far everything is, for the depth map')]];

/**
 * Settings, Motion: what every new analysis of a video starts from (requirement "Motion set in Settings"): the runner's
 * height, the camera, the networks and the ranges and weights of the score. Saved at once, as long as all of it can be used.
 */
export function MotionCard() {
  const place = usePlace(), { folder } = place;
  const [settings, setSettings] = useState<MotionSettings | null>(null), [kept, setKept] = useState<ModelName[] | null>(null);
  const [written, setWritten] = useState<boolean | null>(null);
  useEffect(() => {
    let here = true;
    void Promise.all([keptSettings(folder), keptModels()]).then(([s, networks]) => { if (here) { setSettings(s); setKept(networks); } });
    return () => { here = false; };
  }, [folder]);
  if (!settings || !kept) return <section className="card muted small" aria-label={t('Motion')} style={{ padding: 18 }}>{t('Loading…')}</section>;
  const change = (next: MotionSettings) => {
    setSettings(next);
    if (validSettings(next)) keepSettings(folder, next).then(() => setWritten(true), () => setWritten(false));
    else setWritten(null);
  };
  return (
    <section className="motion" aria-label={t('Motion')}>
      <p className="note settings-note">
        <span>{t('Every new analysis of a video starts from these values and can change them for itself. Analyses already made keep their own.')}</span>
        <span role="status" className={written === false ? 'warning' : undefined}>{written ? t('Saved')
          : written === false ? t('The change could not be saved. See that your data folder is where it was, and try again.') : validSettings(settings) ? '' : t('Not saved yet')}</span>
      </p>
      <div className="motion-settings">
        <section className="card pad">
          <h2>{t('The runner')}</h2>
          <RunnerForm value={settings} onChange={o => change({ ...settings, ...o })} />
        </section>
        <section className="card pad">
          <h2>{t('The analysis')}</h2>
          <AnalysisForm value={settings} onChange={change} />
        </section>
        <section className="card pad">
          <h2>{t('The networks')}</h2>
          <SureForm value={settings} onChange={change} />
          <ul className="network-list">
            {NETWORKS.map(([name, what]) => (
              <li key={name}><span>{t(what)}</span><small>{size(MODELS[name].bytes)} · {kept.includes(name) ? t('in this browser') : t('fetched when first needed')}</small></li>
            ))}
          </ul>
          <button type="button" className="btn sm" disabled={!kept.length} onClick={() => void forgetModels().then(() => setKept([]))}>{t('Remove the networks')}</button>
        </section>
      </div>
      <ScoreCard value={settings.score} onChange={score => change({ ...settings, score })} place={place} />
    </section>
  );
}
