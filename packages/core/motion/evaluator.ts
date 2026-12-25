/** Scores the metrics of a run from 0 to 100. */
import type { FrameMetrics, RunMetrics } from './gait';
import { round, std, sum } from './signal';

export interface MetricRow { label: string; value: string; score: number; note: string }

export interface CategoryScore {
  name_pl: string;
  name_en: string;
  score: number;
  weight: number;      // 0 when the camera view gave nothing to score
  rows: MetricRow[];
}

export interface TechniqueEvaluation {
  overall_score: number;
  grade: string;
  running_style_pl: string;
  running_style_en: string;
  categories: CategoryScore[];
  strengths: string[];
  improvements: string[];
  fps_warning: boolean;
}

/**
 * Steps were found, but too few of them at the speed of the run to tell the cadence or the time of contact: the score is of
 * the rest. Without two landings there is no step to judge, at any speed. Analyses of older versions say nothing of slow motion.
 */
export const hiddenBySlowMotion = (run: Pick<RunMetrics, 'cadence_spm'> & Partial<RunMetrics>) =>
  !!run.slow_motion?.length && (run.step_count ?? 0) > 1 && (run.cadence_spm === null || run.camera_view === 'side' && run.avg_ground_contact_ms === null);

export function evaluate(run: RunMetrics, frames: FrameMetrics[]): TechniqueEvaluation {
  const categories = [
    spring(run), posture(run, frames), cadence(run), vertical(run), legs(run),
    landing(run), upperBody(run), pelvic(run), symmetry(run),
  ];
  const weight = sum(categories.map(c => c.weight));
  const overall = weight > 0 ? clamp(sum(categories.map(c => c.score * c.weight)) / weight) : 50;
  const [running_style_pl, running_style_en] = runningStyle(run);
  return {
    overall_score: round(overall, 1),
    grade: gradeOf(overall),
    running_style_pl,
    running_style_en,
    categories,
    ...narrative(run, categories),
    fps_warning: run.effective_fps > 0 && run.effective_fps < 59,   // cameras call 59.94 sixty
  };
}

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

class Category {
  private rows: MetricRow[] = [];
  private weights: number[] = [];

  add(weight: number, label: string, value: string, score: number, note: string) {
    this.rows.push({ label, value, score, note });
    this.weights.push(weight);
  }

  /** The weighted average of the rows, or the default when there are none. */
  done(name: string, weight: number, byDefault = 50): CategoryScore {
    const { rows, weights } = this;
    const score = rows.length ? sum(rows.map((r, i) => r.score * weights[i])) / sum(weights) : byDefault;
    return { name_pl: name, name_en: name, score: round(score, 1), weight: rows.length ? weight : 0, rows };
  }
}

// ── Categories ───────────────────────────────────────────────────────────────

// A note begins with ✓ only where the row has 75 points or more, and with an arrow only where it has fewer:
// that is also what a category needs to be praised

/** Elastic running: short contact, low duty factor, a phase of flight. */
function spring(run: RunMetrics): CategoryScore {
  const c = new Category();
  const contact = run.avg_ground_contact_ms, flight = run.avg_flight_time_ms, duty = run.duty_factor;
  if (contact !== null) {
    c.add(1.5, 'Ground contact', `${shown(contact, 0)} ms`, within(contact, 140, 260, 80, 460),
      contact < 140 ? 'very short — sprint technique / possible artifact'
        : contact <= 200 ? '✓ short contact — good elastic energy return'
        : contact <= 310 ? '✓ moderate — typical for training pace'
        : contact <= 360 ? '↑ long — shorten contact with active foot placement'
        : '↑ too long — passive ground contact');
  }
  if (flight && contact) {
    const ratio = flight / contact;
    c.add(1.5, 'Flight / contact ratio', `${shown(ratio, 2)}×`, within(ratio, 0.2, 1, 0.05, 3),
      ratio > 1.5 ? '↑ very springy gait'
        : ratio >= 0.5 ? '✓ good elasticity'
        : ratio >= 0.15 ? '⚠ short flight phase — typical at slow pace'
        : '↓ no flight phase — check pace / 30fps measurement');
  }
  if (duty !== null) {
    c.add(1, 'Duty factor', shown(duty, 2), within(duty, 0.25, 0.42, 0.12, 0.58),
      duty < 0.22 ? 'very short — sprint technique / possible artifact'
        : duty <= 0.28 ? '✓ very low — fast pace / sprint technique'
        : duty <= 0.42 ? '✓ good — efficient running technique'
        : duty <= 0.5 ? 'moderate — work on shorter ground contact'
        : '↑ high — short flight phase');
  }
  return c.done('Spring Mechanics', 2.5);
}

/** A slight, steady lean forward from the ankles. */
function posture(run: RunMetrics, frames: FrameMetrics[]): CategoryScore {
  const c = new Category();
  const lean = run.avg_trunk_lean;
  if (lean !== null) {
    c.add(1.5, 'Trunk lean', `${shown(lean, 1)}°`, within(lean, 5, 12, 0, 22),
      lean < 3 ? '↑ too upright — lean forward from ankles (~8°)'
        : lean <= 5 ? 'slightly low — aim for 6–12°'
        : lean <= 12 ? '✓ ideal lean (natural 6–12°)'
        : lean <= 17 ? '⚠ slightly excessive — risk of overload'
        : '↑↑ excessive lean');
  }
  const leans = frames.map(f => f.trunk_lean_angle).filter(v => v !== null);
  if (leans.length >= 10) {
    const sway = std(leans);
    c.add(1, 'Posture stability', `± ${shown(sway, 1)}°`, clamp(100 - sway * 11),
      sway < 1.5 ? '✓ very stable posture'
        : sway < 2.25 ? '✓ good stability'
        : sway < 6 ? '⚠ moderate trunk oscillation'
        : '↑ unstable posture — strengthen core');
  }
  return c.done('Posture', 1.5);
}

function cadence(run: RunMetrics): CategoryScore {
  const c = new Category();
  const spm = run.cadence_spm;
  if (spm !== null) {
    c.add(1, 'Cadence', `${shown(spm, 0)} spm`, within(spm, 170, 185, 148, 205),
      spm < 155 ? '↑ low — increase by ~5% every 2 weeks (metronome/music)'
        : spm < 168 ? '⚠ slightly low — aim for 170–185 spm'
        : spm <= 185 ? '✓ natural / fascial range'
        : spm <= 195 ? 'high — check stride length (may be too short)'
        : '⚠ too high — may shorten stride');
  }
  return c.done('Cadence', 1.5);
}

/** Going up and down does not move the runner forward. */
function vertical(run: RunMetrics): CategoryScore {
  const c = new Category();
  const bounce = run.vertical_oscillation_cm, stride = run.stride_length_cm, leg = run.leg_length_cm;
  if (bounce !== null) {
    c.add(1.2, 'Vertical oscillation', `${shown(bounce, 1)} cm`, atMost(bounce, 8, 15),
      bounce <= 7 ? '✓ excellent vertical efficiency'
        : bounce <= 9 ? '✓ good efficiency'
        : bounce <= 11 ? '⚠ reduce bouncing — run lower'
        : '↑ high vertical energy loss');
  }
  if (stride && leg) {
    const ratio = stride / leg;
    c.add(0.8, 'Stride length', `${shown(stride, 0)} cm`, within(ratio, 0.9, 1.4, 0.5, 2),
      ratio < 0.8 ? '↓ very short — shuffling; increase stride length'
        : ratio <= 1.4 ? `✓ economical stride (= ${shown(ratio, 2)} × leg length)`
        : ratio <= 1.55 ? '⚠ long — check where the foot lands'
        : '↑ overloaded — risk of overstriding');
  }
  return c.done('Vertical Efficiency', 1.5);
}

/** How the leg is bent while it carries the weight. */
function legs(run: RunMetrics): CategoryScore {
  const c = new Category();
  const knee = run.avg_knee_angle_at_contact, ankle = run.avg_ankle_angle_at_contact;
  if (knee !== null) {
    c.add(1.2, 'Knee (mid-stance)', `${shown(knee, 1)}°`, within(knee, 115, 150, 90, 175),
      knee < 109 ? '↓ excessive flexion — possible detection error'
        : knee <= 130 ? '✓ deep flexion — good spring loading'
        : knee <= 150 ? '✓ optimal mid-stance flexion'
        : knee <= 165 ? '⚠ slight flexion — weaker fascial loading'
        : '↑ nearly straight leg — no shock absorption');
  }
  if (ankle !== null) {
    c.add(1, 'Ankle (mid-stance)', `${shown(ankle, 1)}°`, within(ankle, 78, 105, 60, 128),
      ankle < 78 ? '⚠ very deep bend — much load on the Achilles tendon'
        : ankle <= 105 ? '✓ the ankle bends well under the load'
        : ankle <= 118 ? '⚠ small bend — stiff calf or running on the toes'
        : '↑ hardly any bend — possible detection error');
  }
  return c.done('Leg Mechanics', 2);
}

/** The moment the foot touches the ground. */
function landing(run: RunMetrics): CategoryScore {
  const c = new Category();
  const strike = run.foot_strike_pattern;
  const knee = run.avg_landing_knee_angle, ankle = run.avg_landing_ankle_angle;
  const tibia = run.avg_tibia_angle, ahead = run.avg_overstride_cm, flexion = run.knee_flexion_range;
  if (strike) {
    const heel = strike.includes('Heel'), mixed = strike === 'Mixed';
    c.add(2, 'Foot strike pattern', strike.split(' ')[0], heel ? 20 : mixed ? 60 : 100,
      heel ? '↑ heel strikes first — high braking impulse'
        : mixed ? '⚠ one foot lands on the heel, the other on the forefoot'
        : '✓ safe landing — elastic fascial fibers');
  }
  if (knee !== null) {
    c.add(1.5, 'Knee @ contact', `${shown(knee, 1)}°`, within(knee, 150, 170, 120, 178),
      knee < 130 ? '↓ excessive flexion — over-absorption / crouch'
        : knee < 150 ? '⚠ moderate flexion at landing'
        : knee <= 172 ? '✓ nearly straight leg with slight absorption (10–30°)'
        : '↑ too straight — no absorption, risk of heel strike');
  }
  // Between the shin and the way from the ankle to the toes: about 112° when standing, more with
  // the toes pointed down
  if (ankle !== null) {
    c.add(1.5, 'Ankle @ contact', `${shown(ankle, 1)}°`, within(ankle, 100, 130, 80, 150),
      ankle < 100 ? '⚠ toes pulled up — the heel lands first'
        : ankle <= 116 ? '✓ neutral ankle'
        : ankle <= 135 ? '✓ toes slightly down — ready for a springy landing'
        : '↑ toes pointed far down — much load on the calf');
  }
  if (tibia !== null) {
    c.add(1, 'Tibia angle @ contact', `${shown(tibia, 1)}°`, within(tibia, -10, 25, -20, 40),
      tibia < -15 ? '↑ tibia far backward — the foot lands far ahead of the body'
        : tibia < -10 ? '⚠ tibia backward — the foot lands rather far ahead'
        : tibia <= 5 ? '✓ tibia near the vertical, as in good runners'
        : tibia <= 20 ? '✓ tibia slightly forward — active propulsion'
        : tibia <= 28 ? '✓ tibia well forward — forefoot/sprint'
        : '↑ excessive tibia lean');
  }
  // Nearly everybody lands ahead of the hips, which is no fault: in 10,000 m of the World Championships of 2017 by 22 to 27 cm, with the shin 5 to 8° back
  // (Hanley, Thomas, Tucker 2022), and in 9 of 10 films of professionals this program measures 25 to 36 cm. Only a foot far beyond that costs points.
  if (ahead !== null) {
    c.add(1.5, 'Foot ahead of the hips', `${shown(ahead, 1)} cm`, atMost(ahead, 30, 45),
      ahead <= 0 ? '✓ foot under or behind the hips'
        : ahead <= 30 ? '✓ foot ahead of the hips, as in good runners'
        : ahead <= 38 ? '⚠ foot rather far ahead of the hips'
        : `↑ foot ${shown(ahead, 0)} cm ahead of the hips — far, which brakes`);
  }
  if (flexion !== null) {
    c.add(1, 'Knee flexion range', `${shown(flexion, 1)}°`, within(flexion, 15, 40, 5, 60),
      flexion < 8 ? '↓ small range — stiff landing, no load absorption'
        : flexion <= 15 ? '⚠ slight flexion — could increase micro-flexion'
        : flexion <= 45 ? '✓ good flexion range — effective absorption'
        : '↑ large range — possible excessive crouch');
  }
  return c.done('Landing Mechanics', 2);
}

/** Degrees between the ends of a good swing of the upper arm; 45 to 95 in runners filmed from the side. */
const ARMS = [40, 90] as const;

function upperBody(run: RunMetrics): CategoryScore {
  const c = new Category();
  const arms = run.avg_arm_swing, trunk = run.avg_trunk_rotation_range, hips = run.avg_hip_rotation_range;
  if (arms !== null) {   // from one end of the swing to the other
    c.add(1.5, 'Arm swing', `${shown(arms, 1)}°`, within(arms, ...ARMS, 10, 130),
      arms < 20 ? '↓ arms hardly swing — relax shoulders'
        : arms < ARMS[0] ? '⚠ compact arm swing — could increase slightly'
        : arms <= ARMS[1] ? '✓ good arm swing amplitude'
        : arms <= 105 ? '⚠ slightly wide — tighten arm action'
        : '↑ excessive arm swing — wasting energy laterally');
  }
  if (trunk !== null) {
    c.add(1, 'Trunk rotation', `${shown(trunk, 1)}°`, within(trunk, 8, 20, 3, 35),
      trunk < 6.75 ? '↓ stiff upper body — allow more counter-rotation'
        : trunk <= 20 ? '✓ good trunk rotation — efficient counter-balance'
        : trunk <= 28 ? '⚠ slightly excessive rotation'
        : '↑ too much trunk rotation — core stability needed');
  }
  if (hips !== null) {
    c.add(1, 'Hip rotation', `${shown(hips, 1)}°`, within(hips, 6, 16, 2, 28),
      hips < 5 ? '↓ stiff pelvis — allow more rotational freedom'
        : hips <= 16 ? '✓ good pelvic rotation — aids stride'
        : hips <= 22 ? '⚠ slightly excessive pelvic rotation'
        : '↑ too much rotation — energy loss');
  }
  return c.done('Upper Body', 1);
}

function pelvic(run: RunMetrics): CategoryScore {
  const c = new Category();
  const apart = run.avg_thigh_separation, range = run.thigh_separation_range, drop = run.avg_pelvic_drop;
  if (apart !== null) {
    c.add(1.5, 'Thigh separation', `${shown(apart, 1)}°`, within(apart, 30, 55, 15, 70),
      apart < 20 ? '↓ minimal separation — short stride / shuffling'
        : apart <= 35 ? '⚠ compact stride — could open up slightly'
        : apart <= 55 ? '✓ good thigh separation — dynamic stride'
        : apart <= 65 ? '⚠ wide separation — check for overstriding'
        : '↑ excessive — risk of hamstring strain');
  }
  if (range !== null) {
    c.add(1, 'Thigh ROM', `${shown(range, 1)}°`, within(range, 25, 90, 10, 120),
      range < 22 ? '↓ low ROM — stiff hips' : range <= 97 ? '✓ good range of motion' : '↑ very large ROM');
  }
  if (drop !== null) {
    c.add(1.5, 'Pelvic drop', `${shown(drop, 1)}°`, atMost(drop, 4, 12),
      drop < 3 ? '✓ level pelvis — strong hip abductors'
        : drop < 5 ? '✓ minimal drop — good control'
        : drop < 7 ? '⚠ moderate pelvic drop — strengthen glutes'
        : '↑ excessive drop — Trendelenburg sign, work on hip abductors');
  }
  return c.done('Pelvic & Stride', 1.5);
}

/** Left against right. */
function symmetry(run: RunMetrics): CategoryScore {
  const c = new Category();
  const { symmetry_knee: knee, symmetry_ankle: ankle, symmetry_hip: hip, symmetry_step_length: step } = run;
  if (knee !== null) {
    c.add(2, 'Knee L/R', `±${shown(knee, 1)}°`, atMost(knee, 5, 15),
      knee < 3 ? '✓ symmetric gait — no compensation'
        : knee < 6 ? '✓ good symmetry'
        : knee < 10 ? '⚠ asymmetry — watch for overload'
        : '↑ high asymmetry — risk of overuse injury');
  }
  if (ankle !== null) {
    c.add(1.5, 'Ankle L/R', `±${shown(ankle, 1)}°`, atMost(ankle, 4, 12),
      ankle < 3 ? '✓ symmetric foot work'
        : ankle < 6 ? '✓ good ankle symmetry'
        : ankle < 10 ? '⚠ ankle asymmetry'
        : '↑ high asymmetry — foot/knee injury risk');
  }
  if (hip !== null) {
    c.add(1, 'Hip L/R', `±${shown(hip, 1)}°`, atMost(hip, 5, 15),
      hip < 4 ? '✓ symmetric hip movement'
        : hip < 7.5 ? '✓ good hip symmetry'
        : hip < 12 ? '⚠ hip asymmetry — check glute strength'
        : '↑ high asymmetry — compensation pattern');
  }
  if (step !== null) {
    c.add(1.5, 'Step length L/R', `±${shown(step, 1)}%`, atMost(step, 5, 15),
      step < 4 ? '✓ even stride L/R'
        : step < 7.5 ? '✓ good step symmetry'
        : step < 12 ? '⚠ uneven stride — check strength / range of motion'
        : '↑ stride asymmetry — overuse injury risk');
  }
  return c.done('Bilateral Symmetry', 1.5, 75);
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
 * What to praise and what to work on. A category is praised only when none of its rows is off, and the advice is for the
 * side on which its worst row is off: a cadence may be too high too.
 */
function narrative(run: RunMetrics, categories: CategoryScore[]) {
  const { cadence_spm: spm, vertical_oscillation_cm: bounce, avg_trunk_lean: lean, foot_strike_pattern: strike } = run;
  const side = run.camera_view === 'side', reach = run.stride_length_cm! / run.leg_length_cm!;
  const tooShort = (row: string) => row === 'Ground contact' ? run.avg_ground_contact_ms! < 140
    : row === 'Duty factor' ? run.duty_factor! < 0.25 : run.avg_flight_time_ms! > run.avg_ground_contact_ms!;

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
      () => spm! > 185 ? `Cadence ${shown(spm!, 0)} spm — more than needed: relax and let the steps get a little longer`
        : `Cadence ${shown(spm!, 0)} spm — gradually increase toward 170–180 spm`],
    ['Vertical Efficiency',
      bounce ? `Vertical oscillation ${shown(bounce, 1)} cm — energy-efficient running` : 'Good vertical efficiency',
      row => row === 'Stride length' ? reach < 1 ? 'The feet reach little front to back — push off behind you and let the hips open'
          : 'The feet reach far front to back — shorten the step and land closer to the hip'
        : `Oscillation ${shown(bounce!, 1)} cm — practice running with low hip lift and 'quick feet'`],
    ['Landing Mechanics',
      'Good landing mechanics — the leg takes the load well',
      row => row === 'Foot ahead of the hips' || row === 'Tibia angle @ contact' && run.avg_tibia_angle! < -10 ? 'The foot lands far ahead of the body — try slightly shorter and quicker steps'
        : 'Landing mechanics need work — the score in detail shows which angle is off'],
    ['Upper Body',
      'Good upper body dynamics',
      () => !side ? 'The trunk or the hips turn too little or too much — keep the shoulders loose and the trunk firm'
        : run.avg_arm_swing! < ARMS[0] ? 'The arms hardly swing — relax the shoulders and let the arms move from there'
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
    "Lean forward ~8° from the ankles (not the hips) — 'lean into the fall' is a key principle of natural running technique"]);
  if (spm && spm < 162) single.push(['Cadence',
    'Increase cadence by 5% every 2 weeks — apps like Metronome Beats or 170+ bpm playlists help maintain rhythm']);
  if (strike?.includes('Heel')) single.push(['Landing Mechanics',
    'The heel lands first — practice barefoot running on grass and A-skips to transition to midfoot']);
  if (strike === 'Mixed') single.push(['Landing Mechanics',
    'One foot lands on the heel and the other on the forefoot — compare the left and the right leg in the video']);
  if (bounce && bounce > 9) single.push(['Vertical Efficiency',
    "High vertical oscillation wastes energy — imagine 'running under a low ceiling'; focus on horizontal drive, not bouncing up"]);

  const strengths: string[] = [], improvements: string[] = [];
  for (const [name, good, poor] of words) {
    const { weight, score, rows } = categories.find(c => c.name_en === name)!;
    if (!weight) continue;   // what was not measured is not something to work on
    const worst = rows.reduce((a, b) => b.score < a.score ? b : a);
    if (score < 75 || worst.score < 50) improvements.push(poor(worst.label));
    else if (worst.score >= 75 && !single.some(([of]) => of === name)) strengths.push(good);
  }
  improvements.push(...single.map(([, text]) => text), side
    ? 'Seen from the side: the drop of the pelvis and the rotation of the trunk and hips cannot be measured — record from the front or from behind too'
    : 'Seen from the front or from behind: lean, bend of the legs, landing, ground contact and stride cannot be measured — record from the side too');
  return { strengths, improvements };
}
