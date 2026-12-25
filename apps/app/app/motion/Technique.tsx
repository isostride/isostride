import Link from 'next/link';
import type { RunMetrics, TechniqueEvaluation } from '@isostride/core/motion';
import { number, t } from '@isostride/core/i18n';
import { language } from './text';
import { Icon } from './icons';
import { noSteps, said, whyPartial } from './words';

// i18n-ignore: names of classes
const level = (score: number) => score >= 75 ? 'good' : score >= 50 ? 'fair' : 'poor';

/** With fewer landings one that was found badly turns the whole score. */
const ENOUGH_LANDINGS = 6;

export function Score({ evaluation: e, run }: { evaluation: TechniqueEvaluation; run: RunMetrics }) {
  const round = 2 * Math.PI * 52, scored = e.categories.filter(c => c.weight > 0), why = whyPartial(run), partial = why.length > 0;
  // One made before had 50 points for nothing
  const score = scored.length ? e.overall_score : null;
  if (noSteps(run)) return (
    <section className="card pad score">
      <h2>{t('Technique')}</h2>
      <p>{t('No score: the steps were not found. The part may be too short, or the feet are not in the picture.')}</p>
    </section>
  );
  if (score === null) return (
    <section className="card pad score">
      <h2>{t('Technique')}</h2>
      <p>{t('No score: nothing that counts in it was measured in this video. How much each area counts is set in')} <Link href="/settings?tab=motion">{t('Settings')} › {t('Motion')}</Link>.</p>
      {why.map(text => <p key={text} className="warning">{t(text)}</p>)}
    </section>
  );
  return (
    <section className="card pad score">
      <h2>{t('Technique')}</h2>
      <div className="score-top">
        <svg viewBox="0 0 120 120" width="124" height="124" role="img" aria-label={partial ? t('{score} of 100, partial score', { score: number(score, 0) }) : t('{score} of 100, grade {grade}', { score: number(score, 0), grade: e.grade })}>
          <defs><linearGradient id="score-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--accent)" /><stop offset="1" stopColor="var(--accent-2)" /></linearGradient></defs>
          <circle cx="60" cy="60" r="52" className="ring" />
          <circle cx="60" cy="60" r="52" className="ring on" strokeDasharray={`${round * score / 100} ${round}`} transform="rotate(-90 60 60)" />
          <text x="60" y="66" className="ring-value">{number(score, 0)}</text>
          <text x="60" y="84" className="ring-note">/ 100</text>
        </svg>
        {partial ? <div><p className="grade">{t('Partial score')}</p><p className="style">{t('{n} of {all} areas', { n: scored.length, all: e.categories.length })}</p></div>
          : <div><p className="grade">{t('Grade')} <b>{e.grade}</b></p><p className="style">{language() === 'pl' ? said(e.running_style_en) : e.running_style_en}</p></div>}
      </div>
      <ul className="categories">
        {scored.map(c => (
          <li key={c.name_en}><span>{said(c.name_en)}</span><b>{number(c.score, 0)}</b><Meter score={c.score} /></li>
        ))}
      </ul>
      {why.map(text => <p key={text} className="warning">{t(text)}</p>)}
      {run.step_count < ENOUGH_LANDINGS && <p className="warning">{t('Landings found: {n}. For a score to rely on, record at least 6.', { n: run.step_count })}</p>}
      {e.fps_warning && run.avg_ground_contact_ms !== null && <p className="warning">{t('Few frames per second: times of contact and flight are only rough. Record at 60 or more.')}</p>}
    </section>
  );
}

const Meter = ({ score }: { score: number }) => (
  <span className={`meter ${level(score)}`}><i style={{ width: `${Math.max(2, score)}%` }} /></span>
);

/** @param own scored by ranges or weights the runner set */
export function Technique({ evaluation: e, own }: { evaluation: TechniqueEvaluation; own: boolean }) {
  return (
    <>
      <div className="two">
        <Points title={t('What works')} icon="check" kind="good" texts={e.strengths} none={t('Nothing stands out yet.')} />
        <Points title={t('What to work on')} icon="forward" kind="fair" texts={e.improvements} none={t('Nothing that needs work.')} />
      </div>
      <section className="card pad">
        <header className="card-head"><h2>{t('The score in detail')}</h2></header>
        <div className="table-wrap">
          <table className="detail">
            <thead><tr><th>{t('Metric')}</th><th>{t('Value')}</th><th>{t('Points')}</th><th>{t('What it says')}</th></tr></thead>
            {e.categories.filter(c => c.weight > 0).map(c => (
              <tbody key={c.name_en}>
                <tr className="group"><th scope="rowgroup" colSpan={2}>{said(c.name_en)}</th><td><b>{number(c.score, 0)}</b></td><td>{t('weight {n}', { n: number(c.weight, 1) })}</td></tr>
                {c.rows.map(r => (
                  <tr key={r.label}>
                    <td>{said(r.label)}</td><td><b>{said(r.value)}</b></td>
                    <td><span className="points">{number(r.score, 0)}<Meter score={r.score} /></span></td><td>{said(r.note)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
        {own && <p className="note">{t('Scored by your own ranges and weights:')} <Link href="/settings?tab=motion">{t('Settings')} › {t('Motion')}</Link></p>}
      </section>
    </>
  );
}

function Points({ title, icon, kind, texts, none }: { title: string; icon: 'check' | 'forward'; kind: string; texts: string[]; none: string }) {
  return (
    <section className="card pad">
      <h2>{title}</h2>
      {texts.length ? <ul className={`advice ${kind}`}>{texts.map(s => <li key={s}><Icon of={icon} size={14} /><span>{said(s)}</span></li>)}</ul> : <p className="note">{none}</p>}
    </section>
  );
}
