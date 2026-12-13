'use client';

import { useState } from 'react';
import { dimensionsWith, isSet, predicateOf, withPredicate, type Dimension, type Predicate, type RunFilter } from '@isostride/core/blocks';
import { fromPace, number, t, toPace } from '@isostride/core/i18n';
import { minSec, type IndexedRun } from '@isostride/core/kernel';
import type { BuilderOptions } from '@isostride/core/statistics';

/** A dimension's name: the runner's own name of a kind of tag, any other through t(). */
export function dimensionName(d: Dimension, options: BuilderOptions | null): string {
  if (d.key.startsWith('tag:')) return options?.kinds?.find((k) => `tag:${k.id}` === d.key)?.name ?? d.key.slice(4);
  return options?.kindNames?.[d.key] ?? t(d.name);
}

/** A value of a member in words: a weekday, a month by its name; any other as the runs hold it. */
const memberText = (d: Dimension, v: string) => (d.member ? t(d.member(v)) : v);
const paceText = (secPerKm: number) => minSec(toPace(secPerKm));
const parsePace = (text: string): number | null => {
  if (!text.trim()) return null;
  const [m, s] = text.split(':').map(Number);
  return Number.isFinite(m) ? fromPace(m * 60 + (s || 0)) : null;
};
// i18n-ignore: the pattern of a pace, not a text
const PACE_PATTERN = 'm:ss';
const rangeText = (d: Dimension, v: number) => (d.pace ? paceText(v) : number(v));

/** A predicate in a few words: its members (two, then how many more), its range, its text. */
function summary(d: Dimension, p: Predicate): string {
  if ('in' in p) return p.in.length <= 2 ? p.in.map((v) => memberText(d, v)).join(', ') : `${p.in.slice(0, 2).map((v) => memberText(d, v)).join(', ')} +${p.in.length - 2}`;
  if ('contains' in p) return `“${p.contains}”`;
  const unit = d.unit?.() ?? '';
  return `${p.min === null ? '' : rangeText(d, p.min)}–${p.max === null ? '' : rangeText(d, p.max)}${unit ? ` ${unit}` : ''}`;
}

/**
 * The pivot's filter (requirement "Analysis as a pivot"): the dates, which every fact is kept by, and
 * the dimensions of the runs (core/blocks/dimensions, as a segment chooses its runs), which keep the runs'
 * facts; each condition a chip, opened to change it, added from the dimensions the runs have.
 */
export function FilterBar({ filter, runs, options, onChange }: { filter: RunFilter; runs: IndexedRun[]; options: BuilderOptions | null; onChange: (f: RunFilter) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const dims = dimensionsWith((options?.kinds ?? []).map((k) => k.id)).filter((d) => d.kind !== 'range' || (options?.ranges ?? []).includes(d.key));
  const set = (d: Dimension, p: Predicate | null) => onChange(withPredicate(filter, d, p));
  const shown = dims.filter((d) => filter.by[d.key] !== undefined || open === d.key);
  const editing = dims.find((d) => d.key === open) ?? null;

  return (
    <div className="pivot-filter">
      <div className="items-bar" role="group" aria-label={t('Filter')}>
        <label className="pivot-date">{t('From')} <input type="date" value={filter.dateFrom ?? ''} max={filter.dateTo ?? undefined} onChange={(e) => onChange({ ...filter, dateFrom: e.target.value || null })} /></label>
        <label className="pivot-date">{t('To')} <input type="date" value={filter.dateTo ?? ''} min={filter.dateFrom ?? undefined} onChange={(e) => onChange({ ...filter, dateTo: e.target.value || null })} /></label>
        {shown.map((d) => {
          const p = predicateOf(filter, d);
          const name = dimensionName(d, options);
          return (
            <span key={d.key} className={`item-chip${open === d.key ? ' on' : ''}`}>
              <button type="button" className="pivot-chip-open" aria-expanded={open === d.key} onClick={() => setOpen(open === d.key ? null : d.key)}>
                {name}{isSet(p) ? `: ${summary(d, p)}` : ''}
              </button>
              <button className="item-remove" aria-label={t('Remove {name}', { name })} onClick={() => { set(d, null); if (open === d.key) setOpen(null); }}>×</button>
            </span>
          );
        })}
        <select className="btn pivot-add" aria-label={t('Add a filter')} value="" onChange={(e) => e.target.value && setOpen(e.target.value)}>
          <option value="">{t('+ Filter')}</option>
          {dims.filter((d) => !shown.includes(d)).map((d) => <option key={d.key} value={d.key}>{dimensionName(d, options)}</option>)}
        </select>
      </div>
      {editing && <Editor key={editing.key} d={editing} p={predicateOf(filter, editing)} runs={runs} name={dimensionName(editing, options)} onChange={(p) => set(editing, p)} onDone={() => setOpen(null)} />}
    </div>
  );
}

/** A condition of one dimension: its members ticked, a range, or a text. */
function Editor({ d, p, runs, name, onChange, onDone }: { d: Dimension; p: Predicate | null; runs: IndexedRun[]; name: string; onChange: (p: Predicate | null) => void; onDone: () => void }) {
  return (
    <div className="pivot-editor" role="group" aria-label={t('Filter by {name}', { name })}>
      {d.kind === 'members' && <Members d={d} chosen={p && 'in' in p ? p.in : []} runs={runs} onChange={(xs) => onChange({ in: xs })} />}
      {d.kind === 'range' && <Range d={d} p={p && 'min' in p ? p : { min: null, max: null }} onChange={onChange} />}
      {d.kind === 'text' && (
        <label className="pivot-field">{name} <input type="text" value={p && 'contains' in p ? p.contains : ''} onChange={(e) => onChange({ contains: e.target.value })} /></label>
      )}
      <button type="button" className="btn small" onClick={onDone}>{t('Done')}</button>
    </div>
  );
}

function Members({ d, chosen, runs, onChange }: { d: Dimension; chosen: string[]; runs: IndexedRun[]; onChange: (xs: string[]) => void }) {
  const held = [...new Set(runs.map((r) => d.of(r)).filter((v): v is string | number => v !== null && v !== '').map(String))];
  const members = d.members ? d.members.filter((m) => held.includes(m) || chosen.includes(m)) : [...new Set([...held, ...chosen])].sort((a, b) => a.localeCompare(b));
  if (!members.length) return <span className="muted small">{t('No run has a value of it.')}</span>;
  return (
    <div className="pivot-members">
      {members.map((m) => (
        <label key={m} className="pivot-member">
          <input type="checkbox" checked={chosen.includes(m)} onChange={(e) => onChange(e.target.checked ? [...chosen, m] : chosen.filter((x) => x !== m))} />
          {memberText(d, m)}
        </label>
      ))}
    </div>
  );
}

function Range({ d, p, onChange }: { d: Dimension; p: { min: number | null; max: number | null }; onChange: (p: Predicate) => void }) {
  const unit = d.unit?.() ?? '';
  const read = (text: string) => (d.pace ? parsePace(text) : text.trim() === '' ? null : Number(text.replace(',', '.')));
  const field = (which: 'min' | 'max', label: string) => (
    <label className="pivot-field">{label}
      <input type="text" inputMode="decimal" defaultValue={p[which] === null ? '' : rangeText(d, p[which]!)} placeholder={d.pace ? PACE_PATTERN : ''}
        onChange={(e) => { const v = read(e.target.value); if (v === null || Number.isFinite(v)) onChange({ ...p, [which]: v }); }} />
      {unit && <span className="muted small">{unit}</span>}
    </label>
  );
  return <>{field('min', t('From'))}{field('max', t('To'))}</>;
}
