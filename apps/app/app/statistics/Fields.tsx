'use client';

import type { Aggregate } from '@/lib/analysis';
import type { RunFilter } from '@/lib/blocks';
import { t } from '@/lib/i18n';
import type { IndexedRun } from '@/lib/kernel';
import type { BuilderOptions } from '../segments/RuleBuilder';
import { axisName, type AxisDef } from './axes';
import { FilterBar } from './FilterBar';
import { Levels } from './Levels';
import { AGGREGATE_NAMES, DEFAULT_VALUES, GROUP_NAMES, MEASURES, valueId, type MeasureGroup, type Value } from './measures';

const GROUPS: MeasureGroup[] = ['runs', 'log', 'model', 'capacity'];

/** What a pivot is set to: its levels of rows and of columns, its values and its filter. */
export interface PivotConfig {
  rows: string[];
  cols: string[];
  values: Value[];
  filter: RunFilter;
}

/** A value in words: "Distance · sum". */
export const valueName = (v: Value) => `${t(v.measure.name)} · ${t(AGGREGATE_NAMES[v.aggregate])}`;

/**
 * The four fields of a pivot, as the editor of Analysis shows them (as Compare's items are set, in the
 * dialog their pencil opens): the levels of the rows and of the columns, the values (a measure by an
 * aggregate, changed in place), and the filter. Each change is made to the pivot as it stands then.
 */
export function PivotFields({ config, defs, options, runs, onChange }: {
  config: PivotConfig;
  defs: AxisDef[];
  options: BuilderOptions | null;
  runs: IndexedRun[];
  onChange: (change: (c: PivotConfig) => PivotConfig) => void;
}) {
  const nameOf = (d: AxisDef) => axisName(d, options);
  const used = [...config.rows, ...config.cols];
  const setValues = (change: (vs: Value[]) => Value[]) => onChange((c) => ({ ...c, values: change(c.values) }));
  const isDefault = config.values.map(valueId).join(',') === DEFAULT_VALUES.map(valueId).join(',');
  return (
    <div className="pivot-fields">
      <div className="pivot-row"><span className="pivot-label">{t('Rows')}</span>
        <Levels label={t('Rows')} keys={config.rows} defs={defs} used={used} nameOf={nameOf} onChange={(change) => onChange((c) => ({ ...c, rows: change(c.rows) }))} />
      </div>
      <div className="pivot-row"><span className="pivot-label">{t('Columns')}</span>
        <Levels label={t('Columns')} keys={config.cols} defs={defs} used={used} nameOf={nameOf} onChange={(change) => onChange((c) => ({ ...c, cols: change(c.cols) }))} />
      </div>
      <div className="pivot-row">
        <span className="pivot-label">{t('Values')}</span>
        <div className="items-bar" role="group" aria-label={t('Values')}>
          {config.values.map((v) => (
            <span key={valueId(v)} className="item-chip">
              <span>{t(v.measure.name)}</span>
              {v.measure.aggregates.length > 1 ? (
                <select className="pivot-agg" aria-label={t('Aggregate of {name}', { name: t(v.measure.name) })} value={v.aggregate}
                  onChange={(e) => { const id = valueId(v); const aggregate = e.target.value as Aggregate; setValues((vs) => vs.map((x) => (valueId(x) === id ? { ...x, aggregate } : x)).filter((x, j, all) => all.findIndex((y) => valueId(y) === valueId(x)) === j)); }}>
                  {v.measure.aggregates.map((a) => <option key={a} value={a}>{t(AGGREGATE_NAMES[a])}</option>)}
                </select>
              ) : <span className="muted">· {t(AGGREGATE_NAMES[v.aggregate])}</span>}
              <button type="button" className="item-remove" aria-label={t('Remove {name}', { name: valueName(v) })} onClick={() => { const id = valueId(v); setValues((vs) => vs.filter((x) => valueId(x) !== id)); }}>×</button>
            </span>
          ))}
          <select className="btn pivot-add" aria-label={t('Add a value')} value=""
            onChange={(e) => {
              const m = MEASURES.find((x) => x.key === e.target.value);
              if (!m) return;
              // Added by its usual aggregate; a measure shown already by the next one not shown yet.
              setValues((vs) => {
                const shown = vs.filter((v) => v.measure === m).map((v) => v.aggregate);
                const aggregate = shown.length ? m.aggregates.find((a) => !shown.includes(a)) : m.usual;
                return aggregate ? [...vs, { measure: m, aggregate }] : vs;
              });
            }}>
            <option value="">{t('+ Add a value')}</option>
            {GROUPS.map((g) => (
              <optgroup key={g} label={t(GROUP_NAMES[g])}>
                {MEASURES.filter((m) => m.group === g).map((m) => <option key={m.key} value={m.key}>{t(m.name)}</option>)}
              </optgroup>
            ))}
          </select>
          {!isDefault && <button type="button" className="link-button small" onClick={() => setValues(() => DEFAULT_VALUES)}>{t('The usual values')}</button>}
        </div>
      </div>
      <div className="pivot-row">
        <span className="pivot-label">{t('Filter')}</span>
        <FilterBar filter={config.filter} runs={runs} options={options} onChange={(filter) => onChange((c) => ({ ...c, filter }))} />
      </div>
    </div>
  );
}
