/** What is known of the runner and the camera. Used for a new analysis and to measure an old one anew. */
import { useId } from 'react';
import { AVERAGE, type GivenSegments, HEIGHT, LENGTH, type Limits, type MotionSettings, PERSON_SURE, type RunnerOptions, SURE, within } from '@isostride/core/motion';
import { msg, number, t } from '@isostride/core/i18n';
import type { Text } from './text';

const SEGMENTS: [keyof GivenSegments, Text, Text][] = [
  ['shank', msg('Shank'), msg('knee to ankle')], ['thigh', msg('Thigh'), msg('hip to knee')], ['hip_width', msg('Hips'), msg('left to right hip')],
  ['upper_arm', msg('Upper arm'), msg('shoulder to elbow')], ['forearm', msg('Forearm'), msg('elbow to wrist')],
];
const inside = (v: number | null | undefined, limits: Limits) => v === null || v === undefined || within(v, limits);
/** Without a height the lengths are not used. */
const wrongLengths = ({ heightCm, segments = {} }: RunnerOptions) => heightCm ? SEGMENTS.filter(([name]) => !inside(segments[name], LENGTH)) : [];
export const validRunner = (options: RunnerOptions) => inside(options.heightCm, HEIGHT) && !wrongLengths(options).length;
export const validSettings = (settings: MotionSettings) => validRunner(settings) && within(settings.personSure, SURE);

/** @param unfolded the lengths of the body in sight from the start */
export function RunnerForm({ value, onChange, unfolded = false }: { value: RunnerOptions; onChange: (v: RunnerOptions) => void; unfolded?: boolean }) {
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
      <details className="more" open={unfolded}>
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

type OfAnalysis = { value: MotionSettings; onChange: (v: MotionSettings) => void };

/** What is made of the video beside the skeleton, and from how many of its frames. */
export function AnalysisForm({ value, onChange }: OfAnalysis) {
  const set = (change: Partial<MotionSettings>) => onChange({ ...value, ...change });
  return (
    <>
      <div className="field">
        <span>{t('Frames')}</span>
        <Choice label={t('Frames')} value={value.step} onChange={step => set({ step })} options={[[1, t('Every')], [2, t('Every 2nd')], [3, t('Every 3rd')]]} />
      </div>
      <Check checked={value.strobe} onChange={strobe => set({ strobe })} text={t('Whole run in one picture')} note={t('For a camera that stands still')} />
      <Check checked={value.depth} onChange={depth => set({ depth })} text={t('Depth map')} note={t('How far everything is, as a second video')} />
    </>
  );
}

export const SURE_PER_CENT = { least: SURE.least * 100, most: SURE.most * 100 };
/** How sure the detector has to be, in per cent. */
export function SureForm({ value, onChange }: OfAnalysis) {
  const id = useId(), right = within(value.personSure, SURE);
  return (
    <label className="field">
      <span>{t('Certainty of the detector')}</span>
      <span className="with-unit">
        <input type="number" inputMode="numeric" min={SURE_PER_CENT.least} max={SURE_PER_CENT.most} step="any" aria-invalid={!right} aria-describedby={id}
          value={Number.isNaN(value.personSure) ? '' : Number((value.personSure * 100).toFixed(4))}
          onChange={e => onChange({ ...value, personSure: e.target.value === '' ? NaN : Number(e.target.value) / 100 })} />
        <i>%</i>
      </span>
      <small id={id} className={right ? undefined : 'warning'}>{right ? t('How sure the network has to be that it sees a person; usually {usual} %. Lower where the runner is small or dark and is missed, higher where it takes other things for people.', { usual: PERSON_SURE * 100 })
        : t('In per cent, from {least} to {most}.', SURE_PER_CENT)}</small>
    </label>
  );
}

export function Check({ checked, onChange, text, note }: { checked: boolean; onChange: (v: boolean) => void; text: string; note: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span>{text}<small>{note}</small></span>
    </label>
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

