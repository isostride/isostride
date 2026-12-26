'use client';

import { useEffect, useRef, useState } from 'react';
import { msg, t } from '@isostride/core/i18n';
import { forgetModels, keptModels, type ModelName, MODELS, MOTION_DEFAULTS, type MotionSettings, sameMotionSettings, usableSettings } from '@isostride/core/motion';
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
 * height, the camera, the networks and the ranges and weights of the score. Saved at once, all of it that can be used.
 */
export function MotionCard() {
  const place = usePlace(), { folder } = place;
  const [settings, setSettings] = useState<MotionSettings | null>(null), [kept, setKept] = useState<ModelName[] | null>(null);
  const [written, setWritten] = useState<boolean | null>(null);
  // As in the file; the last that could be used; and that before the value being typed, which is what stays when it is refused
  const known = useRef({ at: MOTION_DEFAULTS }), usable = useRef(MOTION_DEFAULTS), before = useRef(MOTION_DEFAULTS);
  const typed = useRef<{ field: EventTarget | null; text: string; begun: boolean }>({ field: null, text: '', begun: false });
  useEffect(() => {
    let here = true;
    void Promise.all([keptSettings(folder), keptModels()]).then(([s, networks]) => {
      if (!here) return;
      known.current = { at: s }; usable.current = before.current = s;
      setSettings(s); setKept(networks);
    });
    return () => { here = false; };
  }, [folder]);
  if (!settings || !kept) return <section className="card muted small" aria-label={t('Motion')} style={{ padding: 18 }}>{t('Loading…')}</section>;
  // A value begins where the text of a field is cut or replaced, and goes on while more is typed at its end: 9 on the way from 10 to 95 is none.
  // Nor is a field that was only emptied on the way to another value, or that holds a minus sign alone, which reads as empty
  const typing = (field: EventTarget, by: Event) => {
    if (!(field instanceof HTMLInputElement) || field.type !== 'number') return;
    const last = typed.current, text = field.value, same = last.field === field;
    if (!same || !last.begun && !(last.text && text.startsWith(last.text))) before.current = usable.current;
    typed.current = { field, text, begun: !text || by instanceof InputEvent && by.inputType.startsWith('delete') };
  };
  const change = (next: MotionSettings) => {
    setSettings(next);
    const now = usableSettings(next, before.current);
    if (sameMotionSettings(now, usable.current) && !validSettings(next)) return;
    usable.current = now;
    keepSettings(folder, known.current, now).then(() => setWritten(true), () => setWritten(false));
  };
  return (
    <section className="motion" aria-label={t('Motion')} onInputCapture={e => typing(e.target, e.nativeEvent)}
      onBlurCapture={() => { typed.current = { field: null, text: '', begun: false }; }}>
      <p className="note settings-note">
        <span>{t('Every new analysis of a video starts from these values and can change them for itself. Analyses already made keep their own.')}</span>
        <span role="status" className={written === false ? 'warning' : undefined}>{written === false ? t('The change could not be saved. See that your data folder is where it was, and try again.')
          : !validSettings(settings) ? t('The marked values are not saved, the others are.') : written && t('Saved')}</span>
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
