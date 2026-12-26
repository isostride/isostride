import type { Report, RunMetrics } from '@isostride/core/motion';
import { msg, number, t } from '@isostride/core/i18n';
import type { Text } from './text';
import { impossible, plain } from './words';

type Numeric = { [K in keyof RunMetrics]: RunMetrics[K] extends number | null ? K : never }[keyof RunMetrics];
// `stride_length_cm` is the reach of a foot around the hips. It is not the way from one
// landing to the next, which is some three times longer; the score is tuned to the reach.
export type Row = [key: Numeric, name: Text, unit: string, digits: number];
export const GROUPS: [Text, Row[]][] = [
  [msg('Rhythm'), [['cadence_spm', msg('Cadence'), msg('steps/min'), 0], ['avg_ground_contact_ms', msg('Ground contact'), 'ms', 0], ['avg_flight_time_ms', msg('Flight'), 'ms', 0], ['duty_factor', msg('Share of the stride on the ground'), '', 2]]],
  [msg('Step'), [['stride_length_cm', msg('Reach of the foot, front to back'), 'cm', 0], ['vertical_oscillation_cm', msg('Up and down'), 'cm', 1], ['leg_length_cm', msg('Length of the leg'), 'cm', 0],
    ['avg_thigh_separation', msg('Between the thighs'), '°', 1], ['thigh_separation_range', msg('Movement of the thighs'), '°', 1]]],
  [msg('Landing'), [['avg_landing_knee_angle', msg('Knee at landing'), '°', 1], ['avg_landing_ankle_angle', msg('Ankle at landing'), '°', 1], ['avg_tibia_angle', msg('Shin from the vertical'), '°', 1], ['avg_overstride_cm', msg('Foot ahead of the hips'), 'cm', 1]]],
  [msg('On the ground'), [['avg_knee_angle_at_contact', msg('Knee'), '°', 1], ['avg_ankle_angle_at_contact', msg('Ankle'), '°', 1], ['knee_flexion_range', msg('Bending of the knee'), '°', 1], ['avg_pelvic_drop', msg('Drop of the pelvis'), '°', 1], ['pelvis_braking', msg('Braking of the pelvis'), '%', 1]]],
  [msg('Upper body'), [['avg_trunk_lean', msg('Lean of the trunk'), '°', 1], ['avg_arm_swing', msg('Swing of the arms'), '°', 1], ['avg_trunk_rotation_range', msg('Rotation of the trunk'), '°', 1], ['avg_hip_rotation_range', msg('Rotation of the hips'), '°', 1]]],
  [msg('Left and right differ by'), [['symmetry_knee', msg('Knee'), '°', 1], ['symmetry_ankle', msg('Ankle'), '°', 1], ['symmetry_hip', msg('Hip'), '°', 1], ['symmetry_step_length', msg('Step'), '%', 1]]],
];
const SEGMENTS: Record<string, Text> = {
  shank: msg('Shank'), thigh: msg('Thigh'), hip_width: msg('Hips'), upper_arm: msg('Upper arm'), forearm: msg('Forearm'), shoulder_width: msg('Shoulders'),
};

const unitText = (unit: string) => unit === 'steps/min' ? t('steps/min') : unit;
export const Value = ({ value, unit, digits }: { value: number; unit: string; digits: number }) =>
  <>{number(value, digits)}{unit === '°' ? '°' : unit && <small> {unitText(unit)}</small>}</>;

const TILES: Row[] = [
  ['cadence_spm', msg('Cadence'), msg('steps/min'), 0], ['avg_ground_contact_ms', msg('Ground contact'), 'ms', 0], ['avg_flight_time_ms', msg('Flight'), 'ms', 0],
  ['vertical_oscillation_cm', msg('Up and down'), 'cm', 1], ['avg_overstride_cm', msg('Foot ahead of the hips'), 'cm', 1], ['avg_trunk_lean', msg('Lean of the trunk'), '°', 1],
];
export const doubtful = (run: RunMetrics, key: Numeric) =>
  key === 'cadence_spm' ? run.cadence_unreliable || impossible.cadence(run[key])
    : key === 'vertical_oscillation_cm' ? impossible.bounce(run[key])
    : key === 'avg_trunk_lean' ? impossible.lean(run[key])
    : key === 'avg_overstride_cm' && impossible.ahead(run[key]);

export function Tiles({ run }: { run: RunMetrics }) {
  return (
    <dl className="tiles">
      {TILES.filter(([k]) => run[k] !== null).map(([k, name, unit, digits]) => (
        <div key={k} className="card"><dd><Value value={run[k]!} unit={unit} digits={digits} /></dd><dt>{t(name)}{doubtful(run, k) && ' ⚠'}</dt></div>
      ))}
      {run.foot_strike_pattern && <div className="card"><dd className="word">{plain(run.foot_strike_pattern)}</dd><dt>{t('How the feet land')}</dt></div>}
    </dl>
  );
}

export function Metrics({ report }: { report: Report }) {
  const { run, charts } = report, { calibration, heightCm } = charts;
  return (
    <section className="card pad">
      <header className="card-head"><h2>{t('All metrics')}</h2></header>
      {run.cadence_unreliable && <p className="warning">{t('The cadence is not reliable: too few frames per second were analysed. Take every frame.')}</p>}
      <div className="metric-groups">
        {GROUPS.map(([title, rows]) => {
          const known = rows.filter(([k]) => run[k] != null);   // an older analysis lacks what is measured since
          return known.length > 0 && (
            <div key={title}>
              <h3>{t(title)}</h3>
              <dl>{known.map(([k, name, unit, digits]) => <div key={k}><dt>{t(name)}</dt><dd><Value value={run[k]!} unit={unit} digits={digits} /></dd></div>)}</dl>
            </div>
          );
        })}
        {calibration?.ratios && heightCm && (
          <div>
            <h3>{t('Measured in the video')}</h3>
            <dl>{Object.entries(calibration.ratios).map(([k, share]) => <div key={k}><dt>{t(SEGMENTS[k])}</dt><dd>{number(share * heightCm, 1)}<small> cm</small></dd></div>)}</dl>
          </div>
        )}
      </div>
      {run.foot_strike_pattern && <p className="note">{t('How the feet land is judged by how far the toes come down after the heel. In 3 to 5 of 10 videos it is off, usually by one step: between the heel and the whole foot, or between the whole foot and the forefoot.')}</p>}
      {run.pelvis_braking != null && <p className="note">{t('Braking of the pelvis is how much slower than the run on average the pelvis goes at its slowest, just after a landing. Those who brake less usually spend less energy. The value may be off by {error} points by chance. Compare it with your own videos, not with other people: between two people the error is larger.', { error: number(run.pelvis_braking_error!, 1) })}</p>}
    </section>
  );
}
