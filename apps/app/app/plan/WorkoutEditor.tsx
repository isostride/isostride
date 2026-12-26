'use client';

import { useEffect, useState } from 'react';
import { duration } from '@isostride/core/format';
import { distanceUnit, fromDistance, msg, number, t, tn, toDistance } from '@isostride/core/i18n';
import {
  SPORTS, courseProblems, estimate, estimateStep, expand, isRepeat, isStructured,
  type Anchors, type Intensity, type IntensityMetric, type Repeat, type Section, type Sport, type Step, type StepKind, type TargetType, type Workout,
} from '@isostride/core/plan';
import { zoneColor } from '@isostride/core/settings';
import { METRIC_WORDS, PROBLEM_WORDS, SPORT_WORDS, STEP_WORDS, TARGET_WORDS, loadUnit, paceField, readPace, readTime, timeField } from '@isostride/core/planner';

/**
 * The builder of a workout (COROS's Training Hub builds one step by step: the runner wanted all the Hub
 * has): its name, sport and description; for a run or a trail run its steps, warm-up, run, recovery and cool-down,
 * and repeats of them, each ended by a distance, a time, a climb or the lap button and held at a heart rate, a pace,
 * an effort pace or a power, as a zone, a percent of the threshold or a range; for another sport its minutes. Under
 * them what it comes to (time, distance, load) and its steps drawn by their effort, and what COROS would refuse.
 */

/** A number typed as text, kept as typed until it reads (a field emptied or half typed does not jump). */
function TextField({ value, show, read, onChange, label, width = 72, placeholder }: {
  value: number | undefined; show: (v: number) => string; read: (text: string) => number | null; onChange: (v: number) => void; label: string; width?: number; placeholder?: string;
}) {
  const [text, setText] = useState(value === undefined ? '' : show(value));
  useEffect(() => { if (value === undefined || read(text) !== value) setText(value === undefined ? '' : show(value)); }, [value]);
  const bad = text.trim() !== '' && read(text) === null;
  return <input type="text" aria-label={label} placeholder={placeholder} style={{ width }} value={text} aria-invalid={bad || undefined}
    onChange={(e) => { setText(e.target.value); const v = read(e.target.value); if (v !== null) onChange(v); }} />;
}

/** "800 m" as metres, "1.5" or "1,5" in the unit shown. */
function readDistance(text: string): number | null {
  const v = text.trim().replace(',', '.');
  const m = v.match(/^(\d+(?:\.\d+)?)\s*m$/i);
  if (m) return Number(m[1]) > 0 ? Math.round(Number(m[1])) : null;
  return /^\d+(?:\.\d+)?$/.test(v) && Number(v) > 0 ? Math.round(fromDistance(Number(v))) : null;
}
const showDistance = (m: number) => (m < 1000 && m % 100 === 0 && distanceUnit() === 'km' ? `${m} m` : number(toDistance(m), 2).replace(/[.,]?0+$/, ''));
const readInt = (lo: number, hi: number) => (text: string) => { const v = Number(text.trim()); return Number.isInteger(v) && v >= lo && v <= hi ? v : null; };

/** The targets a sport ends a step by (COROS's rules: a run by distance or time, a trail run by distance or climb). */
const targetsOf = (sport: Sport): TargetType[] => (sport === 'trail' ? ['distance', 'climb', 'open'] : ['distance', 'time', 'open']); // i18n-ignore: ids, not texts
const metricsOf = (sport: Sport): IntensityMetric[] => (sport === 'trail' ? ['hr', 'pace', 'effort', 'power'] : ['hr', 'pace', 'power']); // i18n-ignore: ids, not texts
type Format = 'zone' | 'percent' | 'range';
const formatOf = (i: Intensity): Format => (i.zone !== undefined ? 'zone' : i.percent ? 'percent' : 'range'); // i18n-ignore: ids, not texts
const formatsOf = (m: IntensityMetric): Format[] => (m === 'power' ? ['range'] : m === 'effort' ? ['zone', 'percent'] : ['zone', 'percent', 'range']); // i18n-ignore: ids, not texts
const FORMAT_WORDS: Record<Format, string> = { zone: msg('Zone'), percent: msg('% of threshold'), range: msg('Range') };

/** A new intensity of a metric and form, in values near the runner's own (the threshold's). */
function intensityFor(metric: IntensityMetric, format: Format, a: Anchors): Intensity {
  if (format === 'zone') return { metric, zone: 2 };
  if (format === 'percent') return { metric, percent: metric === 'hr' ? [80, 90] : [85, 95] };
  if (metric === 'hr') return { metric, range: [Math.round(a.lthr * 0.8), Math.round(a.lthr * 0.88)] };
  if (metric === 'power') return { metric, range: [Math.round((a.thresholdPower ?? 250) * 0.75), Math.round((a.thresholdPower ?? 250) * 0.85)] };
  return { metric, range: [Math.round(a.thresholdPace * 1.15), Math.round(a.thresholdPace * 1.25)] };
}

function IntensityFields({ step, sport, anchors, onChange }: { step: Step; sport: Sport; anchors: Anchors; onChange: (i: Intensity | undefined) => void }) {
  const i = step.intensity;
  // The ends of a range in their order once they are typed: put in order at each key, the end being typed went over to the other field.
  const inOrder = () => { if (i?.range && i.range[0] > i.range[1]) onChange({ metric: i.metric, range: [i.range[1], i.range[0]] }); };
  return (
    <span className="step-intensity">
      <select aria-label={t('Intensity')} value={i?.metric ?? ''} onChange={(e) => onChange(e.target.value ? intensityFor(e.target.value as IntensityMetric, formatsOf(e.target.value as IntensityMetric)[0], anchors) : undefined)}>
        <option value="">{t('Any intensity')}</option>
        {metricsOf(sport).map((m) => <option key={m} value={m}>{t(METRIC_WORDS[m])}</option>)}
      </select>
      {i && (
        <select aria-label={t('Held as')} value={formatOf(i)} onChange={(e) => onChange(intensityFor(i.metric, e.target.value as Format, anchors))}>
          {formatsOf(i.metric).map((f) => <option key={f} value={f}>{t(FORMAT_WORDS[f])}</option>)}
        </select>
      )}
      {i?.zone !== undefined && (
        <select aria-label={t('Zone')} value={i.zone} onChange={(e) => onChange({ metric: i.metric, zone: Number(e.target.value) })}>
          {[1, 2, 3, 4, 5, 6].map((z) => <option key={z} value={z}>Z{z}</option>)}
        </select>
      )}
      {i?.percent && (
        <span className="range">
          <TextField label={t('From %')} value={i.percent[0]} show={String} read={readInt(20, 140)} width={52} onChange={(v) => onChange({ metric: i.metric, percent: [v, i.percent![1]] })} />–
          <TextField label={t('To %')} value={i.percent[1]} show={String} read={readInt(20, 140)} width={52} onChange={(v) => onChange({ metric: i.metric, percent: [i.percent![0], v] })} /><span className="muted small">%</span>
        </span>
      )}
      {i?.range && (
        <span className="range" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) inOrder(); }} onKeyDown={(e) => { if (e.key === 'Enter') inOrder(); }}>
          {i.metric === 'pace' ? (
            <>
              <TextField label={t('Fastest pace')} value={i.range[0]} show={paceField} read={readPace} width={58} onChange={(v) => onChange({ metric: i.metric, range: [v, i.range![1]] })} />–
              <TextField label={t('Slowest pace')} value={i.range[1]} show={paceField} read={readPace} width={58} onChange={(v) => onChange({ metric: i.metric, range: [i.range![0], v] })} />
            </>
          ) : (
            <>
              <TextField label={t('From')} value={i.range[0]} show={String} read={readInt(1, 2000)} width={58} onChange={(v) => onChange({ metric: i.metric, range: [v, i.range![1]] })} />–
              <TextField label={t('To')} value={i.range[1]} show={String} read={readInt(1, 2000)} width={58} onChange={(v) => onChange({ metric: i.metric, range: [i.range![0], v] })} />
            </>
          )}
          <span className="muted small">{i.metric === 'pace' ? `/${distanceUnit()}` : i.metric === 'hr' ? 'bpm' : 'W'}</span>
        </span>
      )}
    </span>
  );
}

function StepRow({ step, sport, anchors, kinds, onChange, onRemove, onMove, n }: {
  step: Step; sport: Sport; anchors: Anchors; kinds: StepKind[]; n: number;
  onChange: (s: Step) => void; onRemove: () => void; onMove: (by: -1 | 1) => void;
}) {
  const setTarget = (target: TargetType) => onChange({ ...step, target, value: target === 'open' ? undefined : target === 'time' ? 600 : target === 'climb' ? 100 : 1000 });
  return (
    <div className={`step-row step-${step.kind}`} role="group" aria-label={t('Step {n}', { n })}>
      <span className="step-n tnum" aria-hidden="true">{n}</span>
      <select aria-label={t('Part')} value={step.kind} onChange={(e) => onChange({ ...step, kind: e.target.value as StepKind })}>
        {kinds.map((k) => <option key={k} value={k}>{t(STEP_WORDS[k])}</option>)}
      </select>
      <select aria-label={t('Ends by')} value={step.target} onChange={(e) => setTarget(e.target.value as TargetType)}>
        {targetsOf(sport).concat(targetsOf(sport).includes(step.target) ? [] : [step.target]).map((x) => <option key={x} value={x}>{t(TARGET_WORDS[x])}</option>)}
      </select>
      {step.target === 'distance' && <span className="range"><TextField label={t('Distance')} value={step.value} show={showDistance} read={readDistance} width={64} onChange={(value) => onChange({ ...step, value })} /><span className="muted small">{distanceUnit()}</span></span>}
      {step.target === 'time' && <TextField label={t('Time')} value={step.value} show={timeField} read={readTime} width={64} placeholder="mm:ss" onChange={(value) => onChange({ ...step, value })} />}{/* i18n-ignore: the format of the time typed, not a text */}
      {step.target === 'climb' && <span className="range"><TextField label={t('Climb')} value={step.value} show={String} read={readInt(1, 9000)} width={60} onChange={(value) => onChange({ ...step, value })} /><span className="muted small">m</span></span>}
      <IntensityFields step={step} sport={sport} anchors={anchors} onChange={(intensity) => onChange(intensity ? { ...step, intensity } : { kind: step.kind, target: step.target, ...(step.value !== undefined ? { value: step.value } : {}) })} />
      <span className="step-actions">
        <button type="button" className="btn icon sm" aria-label={t('Move up')} title={t('Move up')} onClick={() => onMove(-1)}>↑</button>
        <button type="button" className="btn icon sm" aria-label={t('Move down')} title={t('Move down')} onClick={() => onMove(1)}>↓</button>
        <button type="button" className="btn icon sm" aria-label={t('Remove step {n}', { n })} title={t('Remove')} onClick={onRemove}>✕</button>
      </span>
    </div>
  );
}

const moved = <T,>(list: T[], i: number, by: -1 | 1): T[] => {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};
const NEW_STEP: Record<StepKind, Step> = {
  warmup: { kind: 'warmup', target: 'distance', value: 2000, intensity: { metric: 'hr', zone: 1 } },
  run: { kind: 'run', target: 'distance', value: 1000, intensity: { metric: 'pace', zone: 3 } },
  recovery: { kind: 'recovery', target: 'time', value: 120, intensity: { metric: 'hr', zone: 1 } },
  cooldown: { kind: 'cooldown', target: 'distance', value: 1500, intensity: { metric: 'hr', zone: 1 } },
};
/** A new step fit for the sport (a trail run ends no step by time). */
const newStep = (kind: StepKind, sport: Sport): Step => (sport === 'trail' && NEW_STEP[kind].target === 'time' ? { ...NEW_STEP[kind], target: 'distance', value: 400 } : structuredClone(NEW_STEP[kind]));

/** The steps drawn by their effort: each as wide as its time, as high as its share of the threshold speed, coloured as its zone. */
export function StepProfile({ workout, anchors }: { workout: Workout; anchors: Anchors }) {
  const steps = expand(workout).map((s) => ({ s, e: estimateStep(s, anchors) }));
  const total = steps.reduce((a, x) => a + Math.max(x.e.seconds, 30), 0);
  if (!steps.length) return null;
  const W = 600;
  const H = 64;
  let x = 0;
  return (
    <svg className="step-profile" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t('The steps by their effort, {n} steps', { n: steps.length })}>
      {steps.map(({ s, e }, i) => {
        const w = (Math.max(e.seconds, 30) / total) * W;
        const h = Math.max(6, ((e.share - 0.45) / 0.8) * H);
        const z = Math.min(4, Math.max(0, Math.round((e.share - 0.7) / 0.08)));
        const r = <rect key={i} x={x + 0.5} y={H - h} width={Math.max(1, w - 1)} height={h} rx="2" fill={s.kind === 'run' ? zoneColor(z, 5) : 'var(--line-strong)'} />;
        x += w;
        return r;
      })}
    </svg>
  );
}

export function WorkoutEditor({ value, onChange, anchors }: { value: Workout; onChange: (w: Workout) => void; anchors: Anchors }) {
  const w = value;
  const set = (patch: Partial<Workout>) => onChange({ ...w, ...patch });
  const setSections = (sections: Section[]) => set({ sections });
  const e = estimate(w, anchors);
  const problems = isStructured(w.sport) ? courseProblems(w) : [];
  const unit = loadUnit(anchors);
  let n = 0;
  return (
    <div className="workout-editor">
      <div className="workout-head">
        <label className="field-col grow"><span className="muted small">{t('Name')}</span><input type="text" value={w.name} maxLength={100} onChange={(ev) => set({ name: ev.target.value })} /></label>
        <label className="field-col"><span className="muted small">{t('Sport')}</span>
          <select value={w.sport} onChange={(ev) => {
            const sport = ev.target.value as Sport;
            set({ sport, ...(isStructured(sport) ? {} : { minutes: w.minutes ?? (Math.round(e.seconds / 60) || 45) }) });
          }}>
            {SPORTS.map((s) => <option key={s} value={s}>{t(SPORT_WORDS[s])}</option>)}
          </select>
        </label>
      </div>
      <label className="field-col"><span className="muted small">{t('Description, as the watch shows it')}</span><textarea rows={2} value={w.description} onChange={(ev) => set({ description: ev.target.value })} /></label>
      {!isStructured(w.sport) ? (
        <label className="field-col narrow"><span className="muted small">{t('Minutes')}</span>
          <TextField label={t('Minutes')} value={w.minutes} show={String} read={readInt(1, 1440)} onChange={(minutes) => set({ minutes })} />
          <span className="muted small">{t('Planned in the calendar only: COROS takes the steps of a run or a trail run.')}</span>
        </label>
      ) : (
        <>
          <div className="steps" aria-label={t('Steps')}>
            {w.sections.map((s, i) => {
              if (isRepeat(s)) {
                const r: Repeat = s;
                const setRepeat = (next: Repeat) => setSections(w.sections.map((x, j) => (j === i ? next : x)));
                return (
                  <div key={i} className="repeat-block" role="group" aria-label={t('Repeat')}>
                    <div className="repeat-head">
                      <b>{t('Repeat')}</b>
                      <TextField label={t('Times')} value={r.repeat} show={String} read={readInt(1, 99)} width={48} onChange={(repeat) => setRepeat({ ...r, repeat })} />
                      <span className="muted">×</span>
                      <span className="spacer" />
                      <button type="button" className="btn sm" onClick={() => setRepeat({ ...r, steps: [...r.steps, newStep(r.steps.length % 2 ? 'run' : 'recovery', w.sport)] })}>{t('+ Step')}</button>
                      <button type="button" className="btn icon sm" aria-label={t('Move up')} title={t('Move up')} onClick={() => setSections(moved(w.sections, i, -1))}>↑</button>
                      <button type="button" className="btn icon sm" aria-label={t('Move down')} title={t('Move down')} onClick={() => setSections(moved(w.sections, i, 1))}>↓</button>
                      <button type="button" className="btn icon sm" aria-label={t('Remove the repeat')} title={t('Remove')} onClick={() => setSections(w.sections.filter((_, j) => j !== i))}>✕</button>
                    </div>
                    {r.steps.map((x, k) => (
                      <StepRow key={k} n={++n} step={x} sport={w.sport} anchors={anchors} kinds={['run', 'recovery']}
                        onChange={(next) => setRepeat({ ...r, steps: r.steps.map((y, m) => (m === k ? next : y)) })}
                        onRemove={() => setRepeat({ ...r, steps: r.steps.filter((_, m) => m !== k) })}
                        onMove={(by) => setRepeat({ ...r, steps: moved(r.steps, k, by) })} />
                    ))}
                  </div>
                );
              }
              return <StepRow key={i} n={++n} step={s} sport={w.sport} anchors={anchors} kinds={['warmup', 'run', 'recovery', 'cooldown']}
                onChange={(next) => setSections(w.sections.map((x, j) => (j === i ? next : x)))} onRemove={() => setSections(w.sections.filter((_, j) => j !== i))} onMove={(by) => setSections(moved(w.sections, i, by))} />;
            })}
          </div>
          <div className="step-add">
            {(['warmup', 'run', 'recovery', 'cooldown'] as const).map((k) => <button key={k} type="button" className="btn sm" onClick={() => setSections([...w.sections, newStep(k, w.sport)])}>+ {t(STEP_WORDS[k])}</button>)}
            <button type="button" className="btn sm" onClick={() => setSections([...w.sections, { repeat: 4, steps: [newStep('run', w.sport), newStep('recovery', w.sport)] }])}>{t('+ Repeat')}</button>
          </div>
          <StepProfile workout={w} anchors={anchors} />
        </>
      )}
      <div className="workout-sum" aria-live="polite">
        <span><span className="muted small">{t('Time')}</span> <b className="tnum">{duration(e.seconds)}</b></span>
        {e.metres > 0 && <span><span className="muted small">{t('Distance')}</span> <b className="tnum">{number(toDistance(e.metres), 1)} {distanceUnit()}</b></span>}
        <span><span className="muted small">{t('Load')}</span> <b className="tnum">{Math.round(e.load)} {unit}</b></span>
        {e.open > 0 && <span className="muted small">{t('+ {n} steps to the lap button, not counted', { n: e.open })}</span>}
        <span className="muted small">{anchors.hrSpeed
          ? tn(anchors.hrSpeed.runs, 'Estimated from your threshold pace of today and the pace your last {n} run held at its heart rate', 'Estimated from your threshold pace of today and the pace your last {n} runs held at their heart rates')
          : t('Estimated from your threshold pace and heart rate of today')}</span>
      </div>
      {problems.length > 0 && (
        <ul className="workout-problems" aria-label={t('What COROS would refuse')}>
          {[...new Set(problems.map((p) => p.key))].map((k) => <li key={k}>{t(PROBLEM_WORDS[k])} {problems.filter((p) => p.key === k && p.step).length ? <span className="muted">({t('step {n}', { n: problems.filter((p) => p.key === k && p.step).map((p) => p.step).join(', ') })})</span> : null}</li>)}
        </ul>
      )}
    </div>
  );
}
