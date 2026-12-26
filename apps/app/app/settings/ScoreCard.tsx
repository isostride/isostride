'use client';

import { useEffect, useState } from 'react';
import { msg, number, t, tn } from '@isostride/core/i18n';
import { type Area, AREAS, countAnalyses, type MotionPlace, parseScore, scoreAgain, SCORE_FIELDS, type ScoreField, type ScoreOwn, wrongScore } from '@isostride/core/motion';
import { scoreNow } from '../motion/settings';
import { said } from '../motion/words';

const UNITS: Record<string, string> = { spm: msg('steps/min'), '× leg': msg('× length of the leg') };
const unitName = (unit: string) => UNITS[unit] ? t(UNITS[unit]) : unit;
const nameOf = (f: ScoreField) => f.part === 'weight' ? t('How much the area counts') : f.part === 'points' ? `${said('Foot strike pattern')}: ${said(f.label).toLowerCase()}` : said(f.label);

/** The fields of an area by the row they stand in: those of one metric beside each other. */
const rowsOf = (area: Area) => {
  const rows = new Map<string, ScoreField[]>();
  for (const f of SCORE_FIELDS) if (f.area === area) rows.set(`${f.part === 'to' ? 'from' : f.part} ${f.label}`, [...(rows.get(`${f.part === 'to' ? 'from' : f.part} ${f.label}`) ?? []), f]);
  return [...rows.values()];
};
/** From one number to another; with a minus sign in front, a dash alone is not told from it. */
const span = (from: number, to: number) => `${number(from)}${from < 0 ? ' – ' : '–'}${number(to)}`;
function usualOf(fields: ScoreField[]): string {
  const [f, to] = fields, unit = f.unit && ` ${unitName(f.unit)}`, first = number(f.usual);
  if (f.part === 'points') return t('default {value} of 100', { value: first });
  return to ? t('default {value} {unit}', { value: span(f.usual, to.usual), unit: unit.trim() }).trim()
    : f.part === 'to' ? t('default up to {value}', { value: `${first}${unit}` }) : t('default {value} {unit}', { value: first, unit: '' }).trim();
}
const PARTS: Record<ScoreField['part'], string> = { from: msg('from'), to: msg('to'), points: msg('points'), weight: msg('weight') };

/**
 * Settings, Motion: what the score of the technique is given by (requirement "Score set by the runner"): the range of each
 * metric that gets all the points, and how much each area counts. Empty: the default, beside each.
 */
export function ScoreCard({ value, onChange, place }: { value: ScoreOwn; onChange: (v: ScoreOwn) => void; place: MotionPlace }) {
  const [made, setMade] = useState(0), [share, setShare] = useState<number | null>(null), [told, setTold] = useState<string | null>(null);
  useEffect(() => { let here = true; void countAnalyses(place.folder).then(n => { if (here) setMade(n); }, () => undefined); return () => { here = false; }; }, [place]);
  const wrong = wrongScore(value), own = Object.keys(parseScore(value)).length;
  const set = (key: string, text: string) => {
    const { [key]: _, ...rest } = value;
    setTold(null);
    onChange(text === '' ? rest : { ...rest, [key]: Number(text) });
  };
  const again = async () => {
    setShare(0);
    setTold(await scoreNow(place.folder).then(own => scoreAgain(place, own, setShare)).then(n => n ? tn(n, '{n} analysis scored again', '{n} analyses scored again') : t('All analyses have this score already'),
      () => t('Not all analyses could be scored again. See that your data folder is where it was, and try again.')));
    setShare(null);
  };
  return (
    <section className="card form-card models-card" aria-label={t('The score of the technique')}>
      <div className="form-card-head">
        <div>
          <h2>{t('The score of the technique')}</h2>
          <p className="muted small">{t('A metric within its range gets 100 points, and fewer the further it is outside. The score is the mean of the areas by how much they count; one that counts 0 is left out. The words and the advice follow the same ranges.')}</p>
        </div>
        <span className="spacer" />
        {Object.keys(value).length > 0 && <button type="button" className="btn" onClick={() => { setTold(null); onChange({}); }}>{t('Defaults')}</button>}
        {made > 0 && <button type="button" className="btn" disabled={share !== null || wrong.length > 0} onClick={() => void again()}>{share === null ? t('Score the analyses made again') : `${Math.round(share * 100)} %`}</button>}
      </div>
      <p className="muted small models-status" role="status">{told}</p>
      {wrong.length > 0 && <p className="small models-bad" role="alert">{t('These cannot be used (their limits in brackets): {fields}. A range has to end above its start, and some area has to count.', { fields: [...new Set(SCORE_FIELDS.filter(f => wrong.includes(f.key)).map(f => `${f.part === 'weight' ? said(f.area) : nameOf(f)} (${`${span(f.least, f.most)} ${f.unit && unitName(f.unit)}`.trim()})`))].join(', ') })}</p>}
      <details className="form-fold checks-fold">
        <summary>
          <span className="fold-title">{t('Show the ranges and weights')}</span>
          <span className="fold-note muted small">{own ? t('{n} of {all} set by you', { n: own, all: SCORE_FIELDS.length }) : t('all {n} at their defaults', { n: SCORE_FIELDS.length })}</span>
        </summary>
        {(Object.keys(AREAS) as Area[]).map(area => (
          <div key={area} className="form-section" role="group" aria-label={said(area)}>
            <h3>{said(area)}</h3>
            <div className="form-rows">
              {rowsOf(area).map(fields => (
                <div key={fields[0].key} className="form-row">
                  <span className="form-row-label"><span>{nameOf(fields[0])}</span><small>{usualOf(fields)}</small></span>
                  <span className="form-row-input score-range">
                    {fields.map(f => (
                      <input key={f.key} type="number" className="input" inputMode="decimal" min={f.least} max={f.most} step="any" aria-label={`${nameOf(f)}, ${t(PARTS[f.part])}`} aria-invalid={wrong.includes(f.key)}
                        placeholder={number(f.usual)} value={Number.isNaN(value[f.key]) ? '' : value[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} />
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </details>
    </section>
  );
}
