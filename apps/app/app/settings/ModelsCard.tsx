'use client';

import { useEffect, useMemo, useState } from 'react';
import { useOpenFolder } from '@/lib/client';
import { number, t } from '@/lib/i18n';
import { THRESHOLDS, THRESHOLD_FIELDS, thresholdValue } from '@/lib/load';
import { readSettings, writeSettings } from '@/lib/settings';

/** The texts as one key, the empty ones left out: equal keys, nothing changed. */
const key = (t: Record<string, string>) => JSON.stringify(Object.entries(t).filter(([, v]) => v.trim()).sort());

/** A stored value in the unit shown: a share as a percentage, to at most two decimals, written in the language in use (read back with a comma or a point). */
const shown = (v: number, scale: number) => number(Math.round(v * scale * 100) / 100);

/**
 * The thresholds of the models' checks, set by the runner (the runner's "tak" to "Chcesz, żeby te
 * progi (np. 80 % biegów z pasem) dało się ustawiać w Settings?"; requirement "Thresholds of the
 * models"): each in its unit, its default beside it, empty for the default; saved in the data folder
 * with the performance model, so every "Why?" of Performance judges by them.
 */
export function ModelsCard() {
  const { folder } = useOpenFolder();
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string | null>(null);
  /** the thresholds unfolded by the runner: they stay so through a save */
  const [unfolded, setUnfolded] = useState(false);
  /** what is saved, to tell a change not saved yet: only then is there a Save */
  const [saved, setSaved] = useState<string | null>(null);
  /** the texts as saved, to go back to with Cancel */
  const [base, setBase] = useState<Record<string, string>>({});
  useEffect(() => {
    readSettings(folder).then((s) => {
      const own = s.performance.thresholds;
      const typed = Object.fromEntries(THRESHOLD_FIELDS.filter((f) => f.key in own).map((f) => [f.key, shown(own[f.key], f.scale)]));
      setTexts(typed);
      setBase(typed);
      setSaved(key(typed));
    }).catch(() => undefined);
  }, [folder]);

  // Each text read back in its unit: empty is the default; out of range or not a number, wrong.
  const parsed = useMemo(() => THRESHOLD_FIELDS.map((f) => {
    const text = (texts[f.key] ?? '').trim().replace(',', '.');
    if (!text) return { f, value: null, bad: false };
    const n = Number(text);
    return Number.isFinite(n) && n >= f.min && n <= f.max ? { f, value: n / f.scale, bad: false } : { f, value: null, bad: true };
  }), [texts]);
  const bad = parsed.filter((p) => p.bad);
  const groups = [...new Set(THRESHOLD_FIELDS.map((f) => f.group))];

  const dirty = saved !== null && key(texts) !== saved;

  const save = async () => {
    if (bad.length) return;
    const s = await readSettings(folder);
    const thresholds = Object.fromEntries(parsed.filter((p) => p.value !== null).map((p) => [p.f.key, p.value!]));
    // The zones stay as they are: the defaults are not saved as the runner's own.
    await writeSettings(folder, { schemaVersion: 1, ...(s.defaults ? {} : { zones: s.zones }), performance: { ...s.performance, thresholds } });
    setSaved(key(texts));
    setBase(texts);
    setStatus(t('Saved · Performance judges by these now'));
  };

  return (
    <section className="card models-card form-card" aria-label={t('Thresholds of the checks')}>
      <div className="form-card-head">
        <div>
          <h2>{t('Thresholds of the checks')}</h2>
          <p className="muted small">{t(`The thresholds by which every "Why?" of Performance judges a model's assumptions: holds, in doubt or not. Empty: the default, beside each. Kept in your data folder.`)}</p>
        </div>
        <span className="spacer" />
        {Object.values(texts).some((v) => v.trim()) && <button type="button" className="btn" onClick={() => { setTexts({}); setStatus(null); }}>{t('Defaults')}</button>}
        {dirty && <button type="button" className="btn" onClick={() => { setTexts(base); setStatus(null); }}>{t('Cancel')}</button>}
        {dirty && <button type="button" className="btn primary" disabled={bad.length > 0} onClick={save}>{t('Save')}</button>}
      </div>
      {status && <p className="muted small models-status" role="status">{status}</p>}
      {bad.length > 0 && <p className="small models-bad" role="alert">{t('Out of range: {fields}.', { fields: bad.map((b) => `${t(b.f.label)} (${b.f.min}–${b.f.max})`).join('; ') })}</p>}
      {/* Folded at first (the runner's "thresholds i checks dodaktowo byl trzymal zwiniete"): how many are the runner's own on its
          line; open while one is wrong or not saved. */}
      <details className="form-fold checks-fold" open={unfolded || bad.length > 0} onToggle={(e) => setUnfolded(e.currentTarget.open)}>
        <summary>
          <span className="fold-title">{t('Show the thresholds')}</span>
          <span className="fold-note muted small">{Object.keys(base).length ? t('{n} of {all} set by you', { n: Object.keys(base).length, all: THRESHOLD_FIELDS.length }) : t('all {n} at their defaults', { n: THRESHOLD_FIELDS.length })}</span>
        </summary>
      {groups.map((g) => (
        <div key={g} className="form-section" role="group" aria-label={t(g)}>
          <h3>{t(g)}</h3>
          <div className="form-rows">
            {parsed.filter((p) => p.f.group === g).map(({ f, bad: wrong }) => (
              <label key={f.key} className="form-row">
                <span className="form-row-label"><span>{t(f.label)}</span><small>{t('default {value} {unit}', { value: shown(thresholdValue(THRESHOLDS, f.key), f.scale), unit: t(f.unit) })}</small></span>
                <span className="form-row-input">
                  <input className="input" inputMode="decimal" aria-label={t(f.label)} aria-invalid={wrong} value={texts[f.key] ?? ''}
                    placeholder={shown(thresholdValue(THRESHOLDS, f.key), f.scale)} onChange={(e) => { setTexts((x) => ({ ...x, [f.key]: e.target.value })); setStatus(null); }} />
                  <span className="muted small">{t(f.unit)}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
      </details>
    </section>
  );
}
