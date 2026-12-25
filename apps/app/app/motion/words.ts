import { hiddenBySlowMotion, POSSIBLE_CADENCE, type Report, type RunMetrics, type Summary } from '@isostride/core/motion';
import { msg, number, t } from '@isostride/core/i18n';
import { notify } from '@/components';
import { language, technique, type Text } from './text';

/** A change the folder did not take: the screen shows what it was before. */
export const notKept = () => notify({ text: t('The change could not be saved. See that your data folder is where it was, and try again.') });

export const viewName = (view: RunMetrics['camera_view']) =>
  t(view === 'side' ? msg('from the side') : view === 'front' ? msg('from the front') : msg('from behind'));

export const sideName = (side: 'left' | 'right') => t(side === 'left' ? msg('Left') : msg('Right'));

export function clock(seconds: number, digits = 0): string {
  // Rounded before it is cut into minutes, or 59.97 s would be 0:60.0
  const rounded = Number(seconds.toFixed(digits)), whole = Math.floor(rounded / 60), rest = rounded - whole * 60;
  const text = `${whole}:${rest.toFixed(digits).padStart(digits ? 3 + digits : 2, '0')}`;
  return language() === 'pl' ? text.replace('.', ',') : text;
}

/** The words and values of the evaluation, with the decimal comma where the language has one. */
export function said(text: string): string {
  const translated = technique(text);
  return language() === 'pl' ? translated.replace(/(\d)\.(\d)/g, '$1,$2').replace(/ spm$/, ' kroków/min') : translated;
}

/** Without the pictures behind some values. */
export const plain = (text: string) => said(text).replace(/[^\p{L}\p{N}\p{P}\p{Zs}]/gu, '').trim();

/** Problems that the analysis and the storage give in English. */
const PROBLEMS: Text[] = [
  msg('No video track in this file'), msg('The video has no frames'), msg('Too few frames in this part of the video'),
  msg('This browser cannot encode video'), msg('Could not save'), msg('Another analysis is running'), msg('The analysis stopped'),
];
export function problemText(message: string): string {
  const known = PROBLEMS.find(p => p === message);
  if (known) return t(known);
  if (message.startsWith('Could not fetch')) return t('The networks could not be fetched. Check the connection and try again; what was fetched whole stays.');
  if (/unsupported or unrecognizable format/i.test(message)) return t('This file is not a video that can be read');
  if (/quota/i.test(message)) return t('There is no room left in this browser. Delete some analyses and try again.');
  if (/backing store|indexedDB/i.test(message)) return t('The browser cannot open its storage');
  if (/moov|invalid or incomplete|decod|corrupt/i.test(message)) return t('The file is damaged or incomplete. Copy it again from the phone or camera, or choose another video.');
  if (/network error|could not be read|not be found|permission|NotReadable|NotFound/i.test(message))
    return t('The file could not be read. If it was moved, changed or deleted after it was chosen, choose it again.');
  return t('Something went wrong that this page does not know. The browser says: {message}', { message });
}

/** What no run looks like: then the steps were not followed, and the score means nothing. */
export const impossible = {
  cadence: (spm: number | null) => spm !== null && (spm < POSSIBLE_CADENCE[0] || spm > POSSIBLE_CADENCE[1]),
  bounce: (cm: number | null) => cm !== null && cm > 20,
  /** As in a video that lies on its side. */
  lean: (degrees: number | null) => degrees !== null && Math.abs(degrees) > 45,
  ahead: (cm: number | null) => cm !== null && Math.abs(cm) > 70,   // the leg is some 85 cm long
};
/** Analyses made by an older version lack what is measured since. */
type Kept = Pick<RunMetrics, 'cadence_spm'> & Partial<RunMetrics>;
/** Without two landings there is no step to judge; what is left would still give a score. In slow motion there are steps, only no cadence. */
export const noSteps = (run: Kept) => run.cadence_spm === null && !hiddenBySlowMotion(run);

/** Why the score is of a part of the technique only; nothing where it is of all that is seen from the side. */
export function whyPartial(run: Kept): Text[] {
  const why: Text[] = [];
  if (run.camera_view !== 'side') why.push(msg('From the front and from behind only some of the technique can be seen. Do not compare this score with one from the side.'));
  if (hiddenBySlowMotion(run)) why.push(msg('This score leaves out what slow motion does not show. Do not compare it with one from a video at the speed of the run.'));
  return why;
}

/** Where the video is in slow motion, and which results that leaves. Null for one at the speed of the run. */
export function slowMotion({ slow_motion: parts = [], cadence_spm: cadence, avg_ground_contact_ms: contact, avg_flight_time_ms: flight, analysis_duration_s: seconds = 0 }: Kept): string | null {
  if (!parts.length) return null;
  const all = parts[0][1] - parts[0][0] > seconds - 0.01;   // both are rounded
  const where = new Intl.ListFormat(language()).format(parts.map(([from, to]) => t('from {from} to {to}', { from: clock(from, 1), to: clock(to, 1) })));
  const times = t(flight ? msg('the times of contact and flight') : msg('the time of contact'));
  return [
    all ? t('The video is in slow motion.') : t('The video is in slow motion {where}.', { where }),
    cadence !== null && contact ? t('Cadence and {times} come from the rest of it, the angles from all of it.', { times })
      : cadence !== null ? t('The cadence comes from the rest of it, the angles from all of it.')
      : contact ? t('The rest is too short to tell the cadence and gives only {times}. The angles come from all of the video.', { times })
      : t('The angles can be told from it, but not the cadence or the times of contact and flight. For those, choose a video that plays at the speed of the run.'),
  ].join(' ');
}
export const notARun = (run: Pick<RunMetrics, 'cadence_spm' | 'vertical_oscillation_cm' | 'avg_trunk_lean' | 'avg_overstride_cm'>) =>
  impossible.cadence(run.cadence_spm) || impossible.bounce(run.vertical_oscillation_cm) || impossible.lean(run.avg_trunk_lean) || impossible.ahead(run.avg_overstride_cm);

/** A kept analysis whose score says nothing: no steps in it, or results no run has. */
export const doubtful = (a: Summary) => (a.cadence === null && !a.slowMotion)
  || notARun({ cadence_spm: a.cadence, vertical_oscillation_cm: a.bounceCm ?? null, avg_trunk_lean: a.leanDegrees ?? null, avg_overstride_cm: a.aheadCm ?? null });

/** What is written on the exported video, which is seen without the page and its warnings. */
export function captions({ run, evaluation }: Pick<Report, 'run' | 'evaluation'>): string[] {
  const { cadence_spm: cadence, foot_strike_pattern: strike } = run, score = `${number(evaluation.overall_score, 0)}/100`;
  return [
    ['isoStride Motion', ...(noSteps(run) || notARun(run) ? [] : [score, ...(whyPartial(run).length ? [t('partial')] : [])])].join(' · '),
    ...(cadence === null || impossible.cadence(cadence) ? [] : [`${number(cadence, 0)} ${t('steps/min')}`]),
    ...(strike ? [plain(strike)] : []),
  ];
}
