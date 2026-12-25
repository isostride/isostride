/** What is known of the runner and the camera. Used for a new analysis and to measure an old one anew. */
import { useId } from 'react';
import { AVERAGE, type GivenSegments, type RunnerOptions } from '@isostride/core/motion';
import { msg, number, t } from '@isostride/core/i18n';
import type { Text } from './text';

const SEGMENTS: [keyof GivenSegments, Text, Text][] = [
  ['shank', msg('Shank'), msg('knee to ankle')], ['thigh', msg('Thigh'), msg('hip to knee')], ['hip_width', msg('Hips'), msg('left to right hip')],
  ['upper_arm', msg('Upper arm'), msg('shoulder to elbow')], ['forearm', msg('Forearm'), msg('elbow to wrist')],
];
const HEIGHT = { least: 100, most: 230 }, LENGTH = { least: 5, most: 100 };
const inside = (v: number | null | undefined, { least, most }: typeof HEIGHT) => v === null || v === undefined || (v >= least && v <= most);
/** Without a height the lengths are not used. */
const wrongLengths = ({ heightCm, segments = {} }: RunnerOptions) => heightCm ? SEGMENTS.filter(([name]) => !inside(segments[name], LENGTH)) : [];
export const validRunner = (options: RunnerOptions) => inside(options.heightCm, HEIGHT) && !wrongLengths(options).length;

export function RunnerForm({ value, onChange }: { value: RunnerOptions; onChange: (v: RunnerOptions) => void }) {
  const { heightCm, segments = {}, side = 'auto', view = 'auto' } = value;
  const set = (change: Partial<RunnerOptions>) => onChange({ ...value, ...change });
  const numeric = (text: string) => text === '' ? null : Number(text);
  const tall = inside(heightCm, HEIGHT), wrong = wrongLengths(value), id = useId();
  return (
    <>
      <label className="field">
        <span>{t('Height')}</span>
        <span className="with-unit">
          <input type="number" inputMode="decimal" min={HEIGHT.least} max={HEIGHT.most} step="any" placeholder="178"
            value={heightCm ?? ''} aria-invalid={!tall} aria-describedby={id} onChange={e => set({ heightCm: numeric(e.target.value) })} />
          <i>cm</i>
        </span>
        <small id={id} className={tall ? undefined : 'warning'}>{tall ? t('Needed for the 3D skeleton and for centimetres.')
          : t('Height in centimetres, from {least} to {most}.', HEIGHT)}</small>
      </label>
      <div className="field">
        <span>{t('Camera')}</span>
        <Choice label={t('Camera')} value={view} onChange={v => set({ view: v })}
          options={[['auto', t('Detect')], ['side', t('Side')], ['front', t('Front')], ['rear', t('Behind')]]} />
      </div>
      <div className="field">
        <span>{t('Leg measured')}</span>
        <Choice label={t('Leg measured')} value={side} onChange={s => set({ side: s })}
          options={[['auto', t('Better seen')], ['left', t('Left')], ['right', t('Right')]]} />
      </div>
      <details className="more">
        <summary>{t('Lengths of body segments')}</summary>
        <p className="note">{t('Left empty, they are measured in the video.')}</p>
        <div className="segments">
          {SEGMENTS.map(([name, label, hint]) => (
            <label className="field" key={name}>
              <span title={t(hint)}>{t(label)}</span>
              <span className="with-unit">
                <input type="number" inputMode="decimal" min={LENGTH.least} max={LENGTH.most} step="any" disabled={!heightCm} aria-invalid={wrong.some(([n]) => n === name)}
                  placeholder={heightCm ? number(heightCm * AVERAGE[name], 1) : ''} value={segments[name] ?? ''}
                  onChange={e => set({ segments: { ...segments, [name]: numeric(e.target.value) ?? undefined } })} />
                <i>cm</i>
              </span>
            </label>
          ))}
        </div>
      </details>
      {/* Outside, as the lengths may be folded away */}
      {wrong.length > 0 && <p className="warning">{t('Lengths of body segments')}: {wrong.map(([, label]) => t(label)).join(', ')}. {t('In centimetres, from {least} to {most}.', LENGTH)}</p>}
    </>
  );
}

export function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

