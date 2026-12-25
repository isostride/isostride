/** What is known of the runner and the camera. Used for a new analysis and to measure an old one anew. */
import { useId } from 'react';
import { HEIGHT, type Limits, type MotionSettings, PERSON_SURE, type RunnerOptions, SURE, within, wrongScore } from '@isostride/core/motion';
import { t } from '@isostride/core/i18n';

const inside = (v: number | null | undefined, limits: Limits) => v === null || v === undefined || within(v, limits);
export const validRunner = (options: RunnerOptions) => inside(options.heightCm, HEIGHT);
export const validSettings = (settings: MotionSettings) => validRunner(settings) && within(settings.personSure, SURE) && !wrongScore(settings.score).length;

export function RunnerForm({ value, onChange }: { value: RunnerOptions; onChange: (v: RunnerOptions) => void }) {
  const { heightCm, side = 'auto', view = 'auto' } = value;
  const set = (change: Partial<RunnerOptions>) => onChange({ ...value, ...change });
  const numeric = (text: string) => text === '' ? null : Number(text);
  const tall = inside(heightCm, HEIGHT), id = useId();
  return (
    <>
      <label className="field">
        <span>{t('Height')}</span>
        <span className="with-unit">
          <input type="number" inputMode="decimal" min={HEIGHT.least} max={HEIGHT.most} step="any" placeholder="178"
            value={heightCm ?? ''} aria-invalid={!tall} aria-describedby={id} onChange={e => set({ heightCm: numeric(e.target.value) })} />
          <i>cm</i>
        </span>
        <small id={id} className={tall ? undefined : 'warning'}>{tall ? t('Needed for centimetres.')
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

