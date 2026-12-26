/** Scores the metrics of a run from 0 to 100. */
import type { FrameMetrics, RunMetrics } from './gait';
import { type Area, JUDGED, type JudgedKey, type Rules, rulesOf, type ScoreOwn } from './score';
import { round, std, sum } from './signal';

export interface MetricRow { label: string; value: string; score: number; note: string }

export interface CategoryScore {
  name_pl: string;
  name_en: string;
  score: number;
  weight: number;      // 0 when the camera view gave nothing to score, or the runner does not count it
  rows: MetricRow[];
}

export interface TechniqueEvaluation {
  /** Null when nothing that counts was measured: a score of nothing would mislead. The grade is empty then. */
  overall_score: number | null;
  grade: string;
  running_style_pl: string;
  running_style_en: string;
  categories: CategoryScore[];
  strengths: string[];
  improvements: string[];
  fps_warning: boolean;
}

type Leaning = Pick<FrameMetrics, 'trunk_lean_angle'>;

/**
 * Steps were found, but too few of them at the speed of the run to tell the cadence or the time of contact: the score is of
 * the rest. Without two landings there is no step to judge, at any speed. Analyses of older versions say nothing of slow motion.
 */
export const hiddenBySlowMotion = (run: Pick<RunMetrics, 'cadence_spm'> & Partial<RunMetrics>) =>
  !!run.slow_motion?.length && (run.step_count ?? 0) > 1 && (run.cadence_spm === null || run.camera_view === 'side' && run.avg_ground_contact_ms === null);

/** @param own what the runner set in place of the usual ranges and weights */
export function evaluate(run: RunMetrics, frames: Leaning[], own: ScoreOwn = {}): TechniqueEvaluation {
  const rules = rulesOf(own);
  const categories = [
    spring(run, rules), posture(run, frames, rules), cadence(run, rules), vertical(run, rules), legs(run, rules),
    landing(run, rules), upperBody(run, rules), pelvic(run, rules), symmetry(run, rules),
  ];
  const weight = sum(categories.map(c => c.weight));
  const overall = weight > 0 ? clamp(sum(categories.map(c => c.score * c.weight)) / weight) : null;
  const [running_style_pl, running_style_en] = runningStyle(run);
  return {
    overall_score: overall === null ? null : round(overall, 1),
    grade: overall === null ? '' : gradeOf(overall),
    running_style_pl,
    running_style_en,
    categories,
    ...narrative(run, categories, rules),
    fps_warning: run.effective_fps > 0 && run.effective_fps < 59,   // cameras call 59.94 sixty
  };
}

/** The score of an evaluation, also of one made by 0.3, where nothing that counts was given 50 points. */
export const scoreOf = ({ overall_score, categories }: Pick<TechniqueEvaluation, 'overall_score'> & Partial<Pick<TechniqueEvaluation, 'categories'>>): number | null =>
  categories && !categories.some(c => c.weight > 0) ? null : overall_score;

// Rounded as the page rounds the same numbers beside it (src/i18n/index.ts)
const formats = [0, 1, 2].map(digits => new Intl.NumberFormat('en', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false, signDisplay: 'negative' }));
const shown = (value: number, digits: 0 | 1 | 2) => formats[digits].format(value);

// ── Scores ───────────────────────────────────────────────────────────────────

const clamp = (x: number) => Math.min(Math.max(x, 0), 100);

/** 100 from lo to hi, falling in a straight line to 0 at the poor ends. */
function within(value: number, lo: number, hi: number, poorLo: number, poorHi: number): number {
  if (value < lo) return value <= poorLo ? 0 : 100 * (value - poorLo) / (lo - poorLo);
  if (value > hi) return value >= poorHi ? 0 : 100 * (poorHi - value) / (poorHi - hi);
  return 100;
}

/** 100 up to best, falling to 0 at poor. */
const atMost = (value: number, best: number, poor: number) => within(value, -Infinity, best, -Infinity, poor);

const gradeOf = (score: number) =>
  score >= 90 ? 'A+' : score >= 82 ? 'A' : score >= 74 ? 'B+' : score >= 65 ? 'B'
    : score >= 55 ? 'C+' : score >= 45 ? 'C' : 'D';

/** The numbers a text names: the usual ones, or those of the runner's own range. */
const aim = (rules: Rules, key: JudgedKey, usual: string, of = (from: number, to: number) => `${bare(from)}–${bare(to)}`) => {
  const own = rules.own(key);
  return own ? of(...own) : usual;
};
const bare = (v: number) => String(round(v, 1));
const midway = (from: number, to: number) => bare((from + to) / 2);

class Category {
  private rows: MetricRow[] = [];
  private weights: number[] = [];

  add(weight: number, label: string, value: string, score: number, note: string) {
    this.rows.push({ label, value, score, note });
    this.weights.push(weight);
  }

  /** The weighted average of the rows, or the default when there are none. */
  done(name: Area, rules: Rules, byDefault = 50): CategoryScore {
    const { rows, weights } = this;
    const score = rows.length ? sum(rows.map((r, i) => r.score * weights[i])) / sum(weights) : byDefault;
    return { name_pl: name, name_en: name, score: round(score, 1), weight: rows.length ? rules.weight(name) : 0, rows };
  }
}

// ── Categories ───────────────────────────────────────────────────────────────

// A note begins with ✓ wherever the value lies in the range of 100 points, and beside it only down to 75; with an arrow
// only below 75. A category is praised when all its notes begin with ✓. A note that names a number judges by the value
// as it is shown beside it.

/** Elastic running: short contact, low duty factor, a phase of flight. */
function spring(run: RunMetrics, rules: Rules): CategoryScore {
  const c = new Category();
  const contact = run.avg_ground_contact_ms, flight = run.avg_flight_time_ms, duty = run.duty_factor;
  if (contact !== null) {
    const at = rules.at('contact', contact);
    c.add(1.5, 'Ground contact', `${shown(contact, 0)} ms`, within(at, ...JUDGED.contact.good, 80, 460),
      at < 140 ? 'very short — sprint technique / possible artifact'
        : at <= 200 ? '✓ short contact — good elastic energy return'
        : at <= 310 ? '✓ moderate — typical for training pace'
        : at <= 360 ? '↑ long — shorten contact with active foot placement'
        : '↑ too long — passive ground contact');
  }
  if (flight && contact) {
    const ratio = flight / contact;
    const at = rules.at('elasticity', ratio);
    c.add(1.5, 'Flight / contact ratio', `${shown(ratio, 2)}×`, within(at, ...JUDGED.elasticity.good, 0.05, 3),
      at > 1.5 ? '↑ very springy gait'
        : at >= 0.5 ? '✓ good elasticity'
        : at >= JUDGED.elasticity.good[0] ? '✓ short flight phase — as usual at an easy pace'
        : at >= 0.15 ? '⚠ short flight phase — typical at slow pace'
        : '↓ no flight phase — check pace / 30fps measurement');
  }
  if (duty !== null) {
    const at = rules.at('duty', duty);
    c.add(1, 'Duty factor', shown(duty, 2), within(at, ...JUDGED.duty.good, 0.12, 0.58),
      at < 0.22 ? 'very short — sprint technique / possible artifact'
        : at <= 0.28 ? '✓ very low — fast pace / sprint technique'
        : at <= 0.42 ? '✓ good — efficient running technique'
        : at <= 0.5 ? 'moderate — work on shorter ground contact'
        : '↑ high — short flight phase');
  }
  return c.done('Spring Mechanics', rules);
}

/** A slight, steady lean forward from the ankles. */
function posture(run: RunMetrics, frames: Leaning[], rules: Rules): CategoryScore {
  const c = new Category();
  const lean = run.avg_trunk_lean;
  if (lean !== null) {
    const at = rules.at('lean', lean);
    c.add(1.5, 'Trunk lean', `${shown(lean, 1)}°`, within(at, ...JUDGED.lean.good, 0, 22),
      at < 3 ? `↑ too upright — lean forward from ankles (~${aim(rules, 'lean', '8', midway)}°)`
        : at < 4.95 ? `slightly low — aim for ${aim(rules, 'lean', '5–12')}°`
        : at < 12.05 ? `✓ ideal lean (natural ${aim(rules, 'lean', '5–12')}°)`
        : at <= 17 ? '⚠ slightly excessive — risk of overload'
        : '↑↑ excessive lean');
  }
  const leans = frames.map(f => f.trunk_lean_angle).filter(v => v !== null);
  if (leans.length >= 10) {
    const sway = std(leans);
    const at = rules.at('sway', sway);
    c.add(1, 'Posture stability', `± ${shown(sway, 1)}°`, clamp(100 - at * 11),
      at < 1.5 ? '✓ very stable posture'
        : at < 2.25 ? '✓ good stability'
        : at < 6 ? '⚠ moderate trunk oscillation'
        : '↑ unstable posture — strengthen core');
  }
  return c.done('Posture', rules);
}

function cadence(run: RunMetrics, rules: Rules): CategoryScore {
  const c = new Category();
  const spm = run.cadence_spm;
  if (spm !== null) {
    const at = rules.at('cadence', spm);
    c.add(1, 'Cadence', `${shown(spm, 0)} spm`, within(at, ...JUDGED.cadence.good, 148, 205),
      at < 155 ? '↑ low — increase by ~5% every 2 weeks (metronome/music)'
        : at < 169.5 ? `⚠ slightly low — aim for ${aim(rules, 'cadence', '170–185')} spm`
        : at < 185.5 ? '✓ natural / fascial range'
        : at <= 195 ? 'high — check stride length (may be too short)'
        : '⚠ too high — may shorten stride');
  }
  return c.done('Cadence', rules);
}

/** Going up and down does not move the runner forward. */
function vertical(run: RunMetrics, rules: Rules): CategoryScore {
  const c = new Category();
  const bounce = run.vertical_oscillation_cm, stride = run.stride_length_cm, leg = run.leg_length_cm;
  if (bounce !== null) {
    const at = rules.at('bounce', bounce);
    c.add(1.2, 'Vertical oscillation', `${shown(bounce, 1)} cm`, atMost(at, JUDGED.bounce.good[1], 15),
      at <= 7 ? '✓ excellent vertical efficiency'
        : at <= 9 ? '✓ good efficiency'
        : at <= 11 ? '⚠ reduce bouncing — run lower'
        : '↑ high vertical energy loss');
  }
  if (stride && leg) {
    const ratio = stride / leg;
    const at = rules.at('reach', ratio);
    c.add(0.8, 'Stride length', `${shown(stride, 0)} cm`, within(at, ...JUDGED.reach.good, 0.5, 2),
      at < 0.8 ? '↓ very short — shuffling; increase stride length'
        : at <= 1.4 ? `✓ economical stride (= ${shown(ratio, 2)} × leg length)`
        : at <= 1.55 ? '⚠ long — check where the foot lands'
        : '↑ overloaded — risk of overstriding');
  }
  return c.done('Vertical Efficiency', rules);
}

/** How the leg is bent while it carries the weight. */
function legs(run: RunMetrics, rules: Rules): CategoryScore {
  const c = new Category();
  const knee = run.avg_knee_angle_at_contact, ankle = run.avg_ankle_angle_at_contact;
  if (knee !== null) {
    const at = rules.at('kneeStance', knee);
    c.add(1.2, 'Knee (mid-stance)', `${shown(knee, 1)}°`, within(at, ...JUDGED.kneeStance.good, 90, 175),
      at < 109 ? '↓ excessive flexion — possible detection error'
        : at <= 130 ? '✓ deep flexion — good spring loading'
        : at <= 150 ? '✓ optimal mid-stance flexion'
        : at <= 165 ? '⚠ slight flexion — weaker fascial loading'
        : '↑ nearly straight leg — no shock absorption');
  }
  if (ankle !== null) {
    const at = rules.at('ankleStance', ankle);
    c.add(1, 'Ankle (mid-stance)', `${shown(ankle, 1)}°`, within(at, ...JUDGED.ankleStance.good, 60, 128),
      at < 78 ? '⚠ very deep bend — much load on the Achilles tendon'
        : at <= 105 ? '✓ the ankle bends well under the load'
        : at <= 118 ? '⚠ small bend — stiff calf or running on the toes'
        : '↑ hardly any bend — possible detection error');
  }
  return c.done('Leg Mechanics', rules);
}

/** The moment the foot touches the ground. */
function landing(run: RunMetrics, rules: Rules): CategoryScore {
  const c = new Category();
  const strike = run.foot_strike_pattern;
  const knee = run.avg_landing_knee_angle, ankle = run.avg_landing_ankle_angle;
  const tibia = run.avg_tibia_angle, ahead = run.avg_overstride_cm, flexion = run.knee_flexion_range;
  if (strike) {
    const heel = strike.includes('Heel'), mixed = strike === 'Mixed', points = heel ? rules.strike('heel') : mixed ? rules.strike('mixed') : 100;
    c.add(2, 'Foot strike pattern', strike.split(' ')[0], points,
      points >= 75 && (heel || mixed) ? '✓ a landing you count as good'
        : heel ? '↑ heel strikes first — high braking impulse'
        : mixed ? '⚠ one foot lands on the heel, the other on the forefoot'
        : '✓ safe landing — elastic fascial fibers');
  }
  if (knee !== null) {
    const at = rules.at('kneeLanding', knee);
    c.add(1.5, 'Knee @ contact', `${shown(knee, 1)}°`, within(at, ...JUDGED.kneeLanding.good, 120, 178),
      at < 130 ? '↓ excessive flexion — over-absorption / crouch'
        : at < 150 ? '⚠ moderate flexion at landing'
        : at <= 172 ? `✓ nearly straight leg with slight absorption (${aim(rules, 'kneeLanding', '10–30', (from, to) => `${bare(180 - to)}–${bare(180 - from)}`)}°)`
        : '↑ too straight — no absorption, risk of heel strike');
  }
  // Between the shin and the way from the ankle to the toes: about 112° when standing, more with
  // the toes pointed down
  if (ankle !== null) {
    const at = rules.at('ankleLanding', ankle);
    c.add(1.5, 'Ankle @ contact', `${shown(ankle, 1)}°`, within(at, ...JUDGED.ankleLanding.good, 80, 150),
      at < 100 ? '⚠ toes pulled up — the heel lands first'
        : at <= 116 ? '✓ neutral ankle'
        : at <= 135 ? '✓ toes slightly down — ready for a springy landing'
        : '↑ toes pointed far down — much load on the calf');
  }
  if (tibia !== null) {
    const at = rules.at('shin', tibia);
    c.add(1, 'Tibia angle @ contact', `${shown(tibia, 1)}°`, within(at, ...JUDGED.shin.good, -20, 40),
      at < -15 ? '↑ tibia far backward — the foot lands far ahead of the body'
        : at < -10 ? '⚠ tibia backward — the foot lands rather far ahead'
        : at <= 5 ? '✓ tibia near the vertical, as in good runners'
        : at <= 20 ? '✓ tibia slightly forward — active propulsion'
        : at <= 28 ? '✓ tibia well forward — forefoot/sprint'
        : '↑ excessive tibia lean');
  }
  // Nearly everybody lands ahead of the hips, which is no fault: in 10,000 m of the World Championships of 2017 by 22 to 27 cm, with the shin 5 to 8° back
  // (Hanley, Thomas, Tucker 2022), and in 9 of 10 films of professionals this program measures 25 to 36 cm. Only a foot far beyond that costs points.
  if (ahead !== null) {
    const at = rules.at('ahead', ahead);
    c.add(1.5, 'Foot ahead of the hips', `${shown(ahead, 1)} cm`, atMost(at, JUDGED.ahead.good[1], 45),
      at <= 0 ? '✓ foot under or behind the hips'
        : at <= 30 ? '✓ foot ahead of the hips, as in good runners'
        : at <= 38 ? '⚠ foot rather far ahead of the hips'
        : `↑ foot ${shown(ahead, 0)} cm ahead of the hips — far, which brakes`);
  }
  if (flexion !== null) {
    const at = rules.at('kneeBend', flexion);
    c.add(1, 'Knee flexion range', `${shown(flexion, 1)}°`, within(at, ...JUDGED.kneeBend.good, 5, 60),
      at < 8 ? '↓ small range — stiff landing, no load absorption'
        : at < JUDGED.kneeBend.good[0] ? '⚠ slight flexion — could increase micro-flexion'
        : at <= 45 ? '✓ good flexion range — effective absorption'
        : '↑ large range — possible excessive crouch');
  }
  return c.done('Landing Mechanics', rules);
}

/** Degrees between the ends of a good swing of the upper arm; 45 to 95 in runners filmed from the side. */
const ARMS = JUDGED.arms.good;

function upperBody(run: RunMetrics, rules: Rules): CategoryScore {
  const c = new Category();
  const arms = run.avg_arm_swing, trunk = run.avg_trunk_rotation_range, hips = run.avg_hip_rotation_range;
  if (arms !== null) {   // from one end of the swing to the other
    const at = rules.at('arms', arms);
    c.add(1.5, 'Arm swing', `${shown(arms, 1)}°`, within(at, ...ARMS, 10, 130),
      at < 20 ? '↓ arms hardly swing — relax shoulders'
        : at < ARMS[0] ? '⚠ compact arm swing — could increase slightly'
        : at <= ARMS[1] ? '✓ good arm swing amplitude'
        : at <= 105 ? '⚠ slightly wide — tighten arm action'
        : '↑ excessive arm swing — wasting energy laterally');
  }
  if (trunk !== null) {
    const at = rules.at('trunkTurn', trunk);
    c.add(1, 'Trunk rotation', `${shown(trunk, 1)}°`, within(at, ...JUDGED.trunkTurn.good, 3, 35),
      at < 6.75 ? '↓ stiff upper body — allow more counter-rotation'
        : at <= 20 ? '✓ good trunk rotation — efficient counter-balance'
        : at <= 28 ? '⚠ slightly excessive rotation'
        : '↑ too much trunk rotation — core stability needed');
  }
  if (hips !== null) {
    const at = rules.at('hipTurn', hips);
    c.add(1, 'Hip rotation', `${shown(hips, 1)}°`, within(at, ...JUDGED.hipTurn.good, 2, 28),
      at < 5 ? '↓ stiff pelvis — allow more rotational freedom'
        : at <= 16 ? '✓ good pelvic rotation — aids stride'
        : at <= 22 ? '⚠ slightly excessive pelvic rotation'
        : '↑ too much rotation — energy loss');
  }
  return c.done('Upper Body', rules);
}

function pelvic(run: RunMetrics, rules: Rules): CategoryScore {
  const c = new Category();
  const apart = run.avg_thigh_separation, range = run.thigh_separation_range, drop = run.avg_pelvic_drop;
  if (apart !== null) {
    const at = rules.at('thighs', apart);
    c.add(1.5, 'Thigh separation', `${shown(apart, 1)}°`, within(at, ...JUDGED.thighs.good, 15, 70),
      at < 20 ? '↓ minimal separation — short stride / shuffling'
        : at < JUDGED.thighs.good[0] ? '⚠ compact stride — could open up slightly'
        : at <= 55 ? '✓ good thigh separation — dynamic stride'
        : at <= 65 ? '⚠ wide separation — check for overstriding'
        : '↑ excessive — risk of hamstring strain');
  }
  if (range !== null) {
    const at = rules.at('thighRange', range);
    c.add(1, 'Thigh ROM', `${shown(range, 1)}°`, within(at, ...JUDGED.thighRange.good, 10, 120),
      at < 22 ? '↓ low ROM — stiff hips' : at <= 97 ? '✓ good range of motion' : '↑ very large ROM');
  }
  if (drop !== null) {
    const at = rules.at('drop', drop);
    c.add(1.5, 'Pelvic drop', `${shown(drop, 1)}°`, atMost(at, JUDGED.drop.good[1], 12),
      at < 3 ? '✓ level pelvis — strong hip abductors'
        : at < 5 ? '✓ minimal drop — good control'
        : at < 7 ? '⚠ moderate pelvic drop — strengthen glutes'
        : '↑ excessive drop — Trendelenburg sign, work on hip abductors');
  }
  return c.done('Pelvic & Stride', rules);
}

/** Left against right. */
function symmetry(run: RunMetrics, rules: Rules): CategoryScore {
  const c = new Category();
  const { symmetry_knee: knee, symmetry_ankle: ankle, symmetry_hip: hip, symmetry_step_length: step } = run;
  if (knee !== null) {
    const at = rules.at('kneeSides', knee);
    c.add(2, 'Knee L/R', `±${shown(knee, 1)}°`, atMost(at, JUDGED.kneeSides.good[1], 15),
      at < 3 ? '✓ symmetric gait — no compensation'
        : at < 6 ? '✓ good symmetry'
        : at < 10 ? '⚠ asymmetry — watch for overload'
        : '↑ high asymmetry — risk of overuse injury');
  }
  if (ankle !== null) {
    const at = rules.at('ankleSides', ankle);
    c.add(1.5, 'Ankle L/R', `±${shown(ankle, 1)}°`, atMost(at, JUDGED.ankleSides.good[1], 12),
      at < 3 ? '✓ symmetric foot work'
        : at < 6 ? '✓ good ankle symmetry'
        : at < 10 ? '⚠ ankle asymmetry'
        : '↑ high asymmetry — foot/knee injury risk');
  }
  if (hip !== null) {
    const at = rules.at('hipSides', hip);
    c.add(1, 'Hip L/R', `±${shown(hip, 1)}°`, atMost(at, JUDGED.hipSides.good[1], 15),
      at < 4 ? '✓ symmetric hip movement'
        : at < 7.5 ? '✓ good hip symmetry'
        : at < 12 ? '⚠ hip asymmetry — check glute strength'
        : '↑ high asymmetry — compensation pattern');
  }
  if (step !== null) {
    const at = rules.at('stepSides', step);
    c.add(1.5, 'Step length L/R', `±${shown(step, 1)}%`, atMost(at, JUDGED.stepSides.good[1], 15),
      at < 4 ? '✓ even stride L/R'
        : at < 7.5 ? '✓ good step symmetry'
        : at < 12 ? '⚠ uneven stride — check strength / range of motion'
        : '↑ stride asymmetry — overuse injury risk');
  }
  return c.done('Bilateral Symmetry', rules, 75);
}

// ── In words ─────────────────────────────────────────────────────────────────

/** Votes for a natural style and for a heel strike. Most of them are of the rhythm: without it any foot but the heel would be natural. */
function runningStyle(run: RunMetrics): [pl: string, en: string] {
  if (!run.foot_strike_pattern || run.cadence_spm === null) return ['Unclassified', 'Unclassified'];
  let natural = 0, heel = 0;
  const strike = run.foot_strike_pattern;
  if (strike === 'Mixed') return ['Mixed / Transitional ↔️', 'Mixed / Transitional'];
  if (strike.includes('Heel')) heel += 3;
  else natural += 2;
  const { cadence_spm: spm, duty_factor: duty } = run;
  const { avg_ground_contact_ms: contact, avg_trunk_lean: lean, avg_knee_angle_at_contact: knee } = run;
  if (spm >= 170) natural += 2;
  else if (spm >= 162) natural++;
  else if (spm < 155) heel += 2;
  if (duty) {
    if (duty <= 0.32) natural += 2;
    else if (duty <= 0.4) natural++;
    else if (duty > 0.52) heel++;
  }
  if (contact) {
    if (contact < 240) natural++;
    else if (contact > 360) heel++;
  }
  if (lean && lean >= 5 && lean <= 14) natural++;
  if (knee && knee < 148) natural++;

  const share = natural / (natural + heel);
  if (share >= 0.8) return ['Natural / Fascial 🌿', 'Natural / Fascial'];
  // Nobody who lands on the heel is a midfoot striker, however quick the steps
  if (share >= 0.6 && !strike.includes('Heel')) return ['Midfoot striker 🏃', 'Midfoot striker'];
  if (share <= 0.3) return ['Heel striker 👟', 'Heel striker'];
  return ['Mixed / Transitional ↔️', 'Mixed / Transitional'];
}

/**
 * What to praise and what to work on. A category is praised only when each of its rows is, and the advice is for the
 * side on which its worst row is off: a cadence may be too high too.
 */
function narrative(run: RunMetrics, categories: CategoryScore[], rules: Rules) {
  const { cadence_spm: spm, vertical_oscillation_cm: bounce, foot_strike_pattern: strike } = run, side = run.camera_view === 'side';
  // Judged as the rows are; what is said of them has their own numbers
  const lean = rules.at('lean', run.avg_trunk_lean), steps = rules.at('cadence', spm), reach = rules.at('reach', run.stride_length_cm! / run.leg_length_cm!);
  const tooShort = (row: string) => row === 'Ground contact' ? rules.at('contact', run.avg_ground_contact_ms!) < 140
    : row === 'Duty factor' ? rules.at('duty', run.duty_factor!) < 0.25 : rules.at('elasticity', run.avg_flight_time_ms! / run.avg_ground_contact_ms!) > 1;

  const words: [name: string, good: string, poor: (worst: string) => string][] = [
    ['Spring Mechanics',
      'Good spring loading — effective Achilles tendon and fascia recoil',
      row => tooShort(row) ? 'Very short ground contact, as in a sprint — at an easier pace check the video: it takes 60 frames per second or more to measure it'
        : 'Prolonged ground contact — work on quicker toe-off'],
    ['Posture',
      'Good posture — stable trunk and proper forward lean',
      row => row === 'Trunk lean' && lean! > 12 ? 'The trunk leans too far forward — run taller, with the lean from the ankles'
        : "Posture needs improvement — core exercises and 'lean from ankles'"],
    ['Cadence',
      `Cadence ${shown(spm ?? 0, 0)} spm — within optimal natural running range`,
      () => steps! > 185 ? `Cadence ${shown(spm!, 0)} spm — more than needed: relax and let the steps get a little longer`
        : `Cadence ${shown(spm!, 0)} spm — gradually increase toward ${aim(rules, 'cadence', '170–180')} spm`],
    ['Vertical Efficiency',
      bounce ? `Vertical oscillation ${shown(bounce, 1)} cm — energy-efficient running` : 'Good vertical efficiency',
      row => row === 'Stride length' ? reach < 1 ? 'The feet reach little front to back — push off behind you and let the hips open'
          : 'The feet reach far front to back — shorten the step and land closer to the hip'
        : `Oscillation ${shown(bounce!, 1)} cm — practice running with low hip lift and 'quick feet'`],
    ['Landing Mechanics',
      'Good landing mechanics — the leg takes the load well',
      row => row === 'Foot ahead of the hips' || row === 'Tibia angle @ contact' && rules.at('shin', run.avg_tibia_angle!) < -10 ? 'The foot lands far ahead of the body — try slightly shorter and quicker steps'
        : 'Landing mechanics need work — the score in detail shows which angle is off'],
    ['Upper Body',
      'Good upper body dynamics',
      () => !side ? 'The trunk or the hips turn too little or too much — keep the shoulders loose and the trunk firm'
        : rules.at('arms', run.avg_arm_swing!) < ARMS[0] ? 'The arms hardly swing — relax the shoulders and let the arms move from there'
        : 'The arms swing far — keep them calmer and closer to the body'],
    ['Pelvic & Stride',
      side ? 'Dynamic stride — the thighs open well' : 'Good pelvic control — stable hips',
      () => side ? 'The thighs open too little or too far — work on the mobility and strength of the hips'
        : 'The pelvis drops at each step — strengthen hip abductors'],
    ['Leg Mechanics',
      'Good leg mechanics — proper joint angles under load',
      () => 'Leg mechanics need work — focus on active midfoot landing'],
  ];
  // Advice on one metric, and the category it belongs to
  const single: [name: string, text: string][] = [];
  if (lean !== null && lean < 4) single.push(['Posture',
    `Lean forward ~${aim(rules, 'lean', '8', midway)}° from the ankles (not the hips) — 'lean into the fall' is a key principle of natural running technique`]);
  if (steps && steps < 162) single.push(['Cadence',
    `Increase cadence by 5% every 2 weeks — apps like Metronome Beats or ${aim(rules, 'cadence', '170', from => bare(from))}+ bpm playlists help maintain rhythm`]);
  if (strike?.includes('Heel') && rules.strike('heel') < 75) single.push(['Landing Mechanics',
    'The heel lands first — practice barefoot running on grass and A-skips to transition to midfoot']);
  if (strike === 'Mixed' && rules.strike('mixed') < 75) single.push(['Landing Mechanics',
    'One foot lands on the heel and the other on the forefoot — compare the left and the right leg in the video']);
  if (bounce && rules.at('bounce', bounce) > 9) single.push(['Vertical Efficiency',
    "High vertical oscillation wastes energy — imagine 'running under a low ceiling'; focus on horizontal drive, not bouncing up"]);

  const strengths: string[] = [], improvements: string[] = [];
  for (const [name, good, poor] of words) {
    const { weight, score, rows } = categories.find(c => c.name_en === name)!;
    if (!weight) continue;   // what was not measured is not something to work on
    const worst = rows.reduce((a, b) => b.score < a.score ? b : a);
    if (score < 75 || worst.score < 50) improvements.push(poor(worst.label));
    else if (rows.every(r => r.note.startsWith('✓')) && !single.some(([of]) => of === name)) strengths.push(good);
  }
  improvements.push(...single.filter(([name]) => categories.some(c => c.name_en === name && c.weight)).map(([, text]) => text), side
    ? 'Seen from the side: the drop of the pelvis and the rotation of the trunk and hips cannot be measured — record from the front or from behind too'
    : 'Seen from the front or from behind: lean, bend of the legs, landing, ground contact and stride cannot be measured — record from the side too');
  return { strengths, improvements };
}
