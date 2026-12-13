'use client';

import { msg, t } from '@isostride/core/i18n';
import type { AxisDef } from '@isostride/core/statistics';

const AXIS_GROUPS = [['time', msg('Time')], ['runs', msg('Runs')]] as const;

/**
 * The levels of the rows or of the columns of the pivot, the top one first (a year, then its months):
 * each a chip, moved up or down the hierarchy or taken away; a level added from the axes not used on
 * either side.
 */
export function Levels({ label, keys, defs, used, nameOf, onChange }: {
  label: string;
  keys: string[];
  defs: AxisDef[];
  /** the axes used on either side: none is offered twice */
  used: string[];
  nameOf: (d: AxisDef) => string;
  /** the levels changed from those of the link as last written */
  onChange: (change: (keys: string[]) => string[]) => void;
}) {
  const defOf = (k: string) => defs.find((d) => d.key === k);
  const move = (k: string, by: -1 | 1) => onChange((ks) => {
    const i = ks.indexOf(k);
    if (i < 0 || !ks[i + by]) return ks;
    const next = [...ks];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    return next;
  });
  return (
    <div className="items-bar pivot-levels" role="group" aria-label={label}>
      {keys.map((k, i) => {
        const d = defOf(k);
        if (!d) return null;
        const name = nameOf(d);
        return (
          <span key={k} className="pivot-level">
            {i > 0 && <span className="pivot-level-sep" aria-hidden="true">›</span>}
            <span className="item-chip">
              {i > 0 && <button type="button" className="item-remove" aria-label={t('Move {name} up', { name })} onClick={() => move(k, -1)}>‹</button>}
              <span>{name}</span>
              {i < keys.length - 1 && <button type="button" className="item-remove" aria-label={t('Move {name} down', { name })} onClick={() => move(k, 1)}>›</button>}
              <button type="button" className="item-remove" aria-label={t('Remove {name}', { name })} onClick={() => onChange((ks) => ks.filter((x) => x !== k))}>×</button>
            </span>
          </span>
        );
      })}
      <select className="btn pivot-add" aria-label={t('Add a level to {side}', { side: label })} value="" onChange={(e) => { const k = e.target.value; if (k) onChange((ks) => (ks.includes(k) ? ks : [...ks, k])); }}>
        <option value="">{keys.length ? t('+ Level') : t('+ Add')}</option>
        {AXIS_GROUPS.map(([g, name]) => (
          <optgroup key={g} label={t(name)}>
            {defs.filter((d) => d.group === g && !used.includes(d.key)).map((d) => <option key={d.key} value={d.key}>{nameOf(d)}</option>)}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
