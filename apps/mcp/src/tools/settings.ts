import { z } from 'zod';
import { readDefinitions } from '@isostride/core/blocks';
import { changeCheckThresholds, changeGear, changeModel, changePodCorrection, changeTags, changeZones, deleteTagKind, renameTagValue, usesTagKind } from '@isostride/core/edit';
import { PATHS, readJson } from '@isostride/core/fs';
import { shoeSummary, type FootpodFile } from '@isostride/core/footpod';
import { addKind, newGearId, newKindId, readGear, readRunTags, renameKind, tagKindsOf, withKindValues, type Gear, type RunTagsFile } from '@isostride/core/gear';
import { HEIGHT, MOTION_DEFAULTS, parseScore, readMotionSettings, SCORE_FIELDS, SIDES_TO_CHOOSE, STEPS, SURE, VIEWS_TO_CHOOSE, writeMotionSettings, wrongScore, type MotionSettings } from '@isostride/core/motion';
import { dayOfTime } from '@isostride/core/kernel';
import { THRESHOLD_FIELDS, shownThreshold, storedThreshold, thresholdValue, thresholdsOf } from '@isostride/core/load';
import {
  CURVE_MODELS, HEAT_SCALES, LOAD_MODELS, PERFORMANCE_RANGES, RUN_FIGURES, isLogZone, readScreens, sortBoundaries, writeScreens, zoneMetricsOf, type CurveModel, type LoadModel, type RunFigure,
} from '@isostride/core/settings';
import { day, tool } from '../tool';
import { kept, round } from '../words';
import { ToolError } from '../workspace';
import { measurementRow } from './log';

const LOADS = LOAD_MODELS.map((m) => m.key) as LoadModel[];
const CURVES = CURVE_MODELS.map((m) => m.key) as CurveModel[];
const FIGURES = RUN_FIGURES.map((f) => f.key) as RunFigure[];
const WHAT = { from: '100 points from', to: '100 points up to', points: 'points of that landing', weight: 'how much the area counts' };
/** The settings of Motion in the words and units of the tools. */
const motionRow = (m: MotionSettings) => ({ height_cm: m.heightCm, camera: m.view, leg: m.side, every_nth_frame: m.step, person_certainty_percent: round(m.personSure * 100, 1), whole_run_picture: m.strobe, depth_map: m.depth,
  score: SCORE_FIELDS.map((f) => kept({ key: f.key, area: f.area, what: `${f.label}: ${WHAT[f.part]}`, value: m.score[f.key] ?? f.usual, unit: f.unit || null, from: f.least, to: f.most, own: f.key in m.score || null })) });
/** A kind of tag by its id or its name. */
function kindOf(file: RunTagsFile, name: string) {
  const kinds = tagKindsOf(file.dictionary);
  const k = kinds.find((x) => x.id === name || (x.own ?? x.name).toLowerCase() === name.trim().toLowerCase());
  if (!k) throw new ToolError(`No kind of tag "${name}": ${kinds.map((x) => x.own ?? x.name).join(', ')}.`);
  return { ...k, shown: k.own ?? k.name };
}

export const settingsTools = [
  tool({
    name: 'get_settings', title: 'Settings', kind: 'read',
    description: 'What the app\'s Settings hold in the data folder: the measurements, the zones, the model and its checks\' thresholds, the gear with its distance and what each foot pod was judged to be off by, the kinds of tag with their values, what the screens show, and what the analysis of a video on the Motion screen starts from. The language, units, theme and map belong to the browser and are not here.',
    input: {},
    run: async (ws) => {
      const [s, runs, metrics, gear, tags, screens, pods, defs, motion] = await Promise.all([ws.settings(), ws.runs(), ws.metrics(), readGear(ws.folder), readRunTags(ws.folder), readScreens(ws.folder), readJson<FootpodFile>(ws.folder, PATHS.footpod), readDefinitions(ws.folder), readMotionSettings(ws.folder)]);
      const p = s.performance;
      const thresholds = thresholdsOf(p.thresholds);
      const worn = (g: Gear) => runs.filter((r) => (g.type === 'shoes' ? r.shoes === g.name : g.type === 'hrSensor' ? r.heartRateSource === g.name : false));
      return {
        measurements: (s.measurements ?? []).map(measurementRow),
        zones: kept({ ...(s.defaults ? { defaults: 'the app\'s own, not set by the runner yet' } : {}), boundaries: Object.fromEntries(zoneMetricsOf(metrics).filter((z) => s.zones[z.key]).map((z) => [z.key, { boundaries: s.zones[z.key], unit: z.pace ? 's/km' : z.unit, set_by: isLogZone(z.key) ? 'set_measurement' : 'change_settings' }])) }),
        better: s.directions ?? {},
        model: kept({
          load_model: p.load, load_models: LOAD_MODELS.map((m) => `${m.key}: ${m.name} (${m.unit})`), curve_model: p.curve, curve_models: CURVE_MODELS.map((m) => `${m.key}: ${m.name}`), sex: p.sex, fitness_days: p.fitnessDays, fatigue_days: p.fatigueDays,
          resting_hr: p.restHr, max_hr: p.maxHr, threshold_pace_s_per_km: p.thresholdPace, threshold_power_w: p.thresholdPower,
        }),
        check_thresholds: THRESHOLD_FIELDS.map((f) => kept({ key: f.key, what: `${f.group}: ${f.label}`, value: round(shownThreshold(f, thresholdValue(thresholds, f.key)), 2), unit: f.unit, from: f.min, to: f.max, own: p.thresholds[f.key] !== undefined || null })),
        foot_pod_correction: s.podCorrection ?? false,
        gear: gear.map((g) => {
          const of = worn(g);
          return kept({
            id: g.id, type: g.type, name: g.name, from: g.from, to: g.to, ...(g.type === 'footPod' ? {} : { runs: of.length, km: round(of.reduce((n, r) => n + r.distance, 0) / 1000) }),
            judged: g.type === 'footPod' ? shoeSummary(pods?.runs ?? [], g.id).map((x) => kept({ shoes: gear.find((y) => y.id === x.shoesId)?.name, watch: x.device, runs: x.runs, error_percent: x.error === null ? null : round(x.error * 100, 1), change_the_factor_in_the_watch_by_percent: x.change === null ? null : round(x.change * 100, 1), last_run: dayOfTime(x.last) })) : null,
          });
        }),
        tags: tagKindsOf(tags.dictionary).map((k) => kept({ id: k.id, name: k.own ?? k.name, values: k.values, built_in: k.builtIn || null, segments_choosing_by_it: defs.filter((d) => usesTagKind(d, k.id)).length || null })),
        screens: { run_figures: screens.run, run_figures_to_choose: RUN_FIGURES.map((f) => `${f.key}: ${f.name}`), bin_widths: screens.bins, heatmap: screens.heat, log_shows: screens.log },
        motion: motionRow(motion ?? MOTION_DEFAULTS),
      };
    },
  }),
  tool({
    name: 'change_settings', title: 'Change the settings', kind: 'change',
    description: 'Changes the settings named; the rest stays. The heart rates, the thresholds, the weight and the zones of heart rate, pace and power are measurements with a day: set_measurement. A change of the model computes the loads of every run again.',
    input: {
      zones: z.record(z.string(), z.array(z.number()).min(1).max(10)).optional().describe('of a metric such as cadence: the boundaries between its zones, Z1 up'),
      better: z.record(z.string(), z.enum(['higher', 'lower', 'neutral'])).optional().describe('which way a metric is better; neutral: not judged'),
      load_model: z.enum(LOADS).optional(), curve_model: z.enum(CURVES).optional(), sex: z.enum(['male', 'female']).optional().describe('the load model\'s weights'),
      fitness_days: z.number().min(PERFORMANCE_RANGES.fitnessDays[0]).max(PERFORMANCE_RANGES.fitnessDays[1]).optional(), fatigue_days: z.number().min(PERFORMANCE_RANGES.fatigueDays[0]).max(PERFORMANCE_RANGES.fatigueDays[1]).optional(),
      check_thresholds: z.record(z.string(), z.number().nullable()).optional().describe('by the key and in the unit get_settings gives; null: the default again'),
      foot_pod_correction: z.boolean().optional().describe('speed and distance of the runs corrected by what their foot pod was judged to be off by'),
      run_figures: z.array(z.enum(FIGURES)).optional().describe('the figures under a run\'s chart, in their order'),
      bin_widths: z.record(z.string(), z.number().positive().nullable()).optional().describe('of a metric\'s histogram; null: the app\'s own'),
      heatmap: z.object({ low: z.string().regex(/^#[0-9a-f]{6}$/i), high: z.string().regex(/^#[0-9a-f]{6}$/i) }).strict().optional().describe(`two colours, as ${HEAT_SCALES.map((h) => `${h.name} ${h.scale.low} ${h.scale.high}`).join(', ')}`),
      log_shows: z.object({ measurements: z.boolean().optional(), plan: z.boolean().optional(), videos: z.boolean().optional() }).strict().optional(),
      motion: z.object({
        height_cm: z.number().min(HEIGHT.least).max(HEIGHT.most).nullable().optional(),
        camera: z.enum(VIEWS_TO_CHOOSE).optional(), leg: z.enum(SIDES_TO_CHOOSE).optional().describe('the leg measured; auto: the one better seen'), every_nth_frame: z.number().int().min(STEPS[0]).max(STEPS[STEPS.length - 1]).optional(),
        person_certainty_percent: z.number().min(SURE.least * 100).max(SURE.most * 100).optional().describe('how sure the detector has to be that it sees a person'), whole_run_picture: z.boolean().optional(), depth_map: z.boolean().optional(),
        score: z.record(z.string(), z.number().nullable()).optional().describe('what the score of the technique is given by, by the key get_settings gives; null: the default again. Analyses made keep their score until "Score the analyses made again" in Settings › Motion'),
      }).strict().optional().describe('what the next analyses of a video start from; those made keep their own'),
    },
    run: (ws, a) => ws.change('change_settings', async (folder) => {
      const said: string[] = [];
      const metrics = await ws.metrics();
      if (a.zones || a.better) {
        const known = zoneMetricsOf(metrics).map((m) => m.key);
        for (const k of Object.keys(a.zones ?? {})) {
          if (isLogZone(k)) throw new ToolError(`The zones of ${k} are a measurement with a day: set_measurement with kind zones.`);
          if (!known.includes(k)) throw new ToolError(`No zones of "${k}": ${known.filter((x) => !isLogZone(x)).join(', ')}.`);
        }
        for (const k of Object.keys(a.better ?? {})) if (!metrics.some((m) => m.key === k) && k !== 'efficiency') throw new ToolError(`No metric "${k}".`);
        const before = (await ws.settings()).directions ?? {};
        const directions = a.better ? Object.fromEntries(Object.entries({ ...before, ...a.better }).filter((e): e is [string, 'higher' | 'lower'] => e[1] !== 'neutral')) : undefined;
        await changeZones(folder, a.zones ? Object.fromEntries(Object.entries(a.zones).map(([k, v]) => [k, sortBoundaries(k, v)])) : null, directions);
        said.push(...Object.keys(a.zones ?? {}).map((k) => `zones of ${k}`), ...Object.entries(a.better ?? {}).map(([k, v]) => `${k} better ${v}`));
      }
      const model = kept({ load: a.load_model, curve: a.curve_model, sex: a.sex, fitnessDays: a.fitness_days, fatigueDays: a.fatigue_days });
      if (Object.keys(model).length) { await changeModel(folder, model); said.push(`model ${Object.entries(model).map(([k, v]) => `${k} ${v}`).join(', ')}`); }
      if (a.check_thresholds) {
        const own = { ...(await ws.settings()).performance.thresholds };
        for (const [k, v] of Object.entries(a.check_thresholds)) {
          const f = THRESHOLD_FIELDS.find((x) => x.key === k);
          if (!f) throw new ToolError(`No threshold "${k}": ${THRESHOLD_FIELDS.map((x) => x.key).join(', ')}.`);
          if (v === null) { delete own[k]; continue; }
          if (v < f.min || v > f.max) throw new ToolError(`${k} lies between ${f.min} and ${f.max} ${f.unit}.`);
          own[k] = storedThreshold(f, v);
        }
        await changeCheckThresholds(folder, own);
        said.push(`thresholds ${Object.keys(a.check_thresholds).join(', ')}`);
      }
      if (a.foot_pod_correction !== undefined) { await changePodCorrection(folder, a.foot_pod_correction); said.push(`foot pod correction ${a.foot_pod_correction ? 'on' : 'off'}`); }
      if (a.run_figures || a.bin_widths || a.heatmap || a.log_shows) {
        const s = await readScreens(folder);
        for (const k of Object.keys(a.bin_widths ?? {})) if (!metrics.some((m) => m.key === k) && k !== 'efficiency') throw new ToolError(`No metric "${k}".`);
        const bins = Object.fromEntries(Object.entries({ ...s.bins, ...a.bin_widths }).filter((e): e is [string, number] => e[1] !== null));
        await writeScreens(folder, { run: a.run_figures ?? s.run, bins, heat: a.heatmap ?? s.heat, log: { ...s.log, ...a.log_shows } });
        said.push('what the screens show');
      }
      if (a.motion && Object.keys(a.motion).length) {
        const m = a.motion, s = (await readMotionSettings(folder)) ?? MOTION_DEFAULTS;
        const score = Object.fromEntries(Object.entries({ ...s.score, ...m.score }).filter((e): e is [string, number] => e[1] !== null));
        const unknown = Object.keys(score).filter((k) => !SCORE_FIELDS.some((f) => f.key === k)), wrong = wrongScore(score);
        if (unknown.length) throw new ToolError(`Nothing of the score is called ${unknown.join(', ')}: get_settings gives the keys.`);
        if (wrong.length) throw new ToolError(`These cannot be used: ${wrong.join(', ')}. A range ends above its start, within its limits, and some area has to count.`);
        await writeMotionSettings(folder, {
          heightCm: m.height_cm === undefined ? s.heightCm : m.height_cm, view: m.camera ?? s.view, side: m.leg ?? s.side, step: m.every_nth_frame ?? s.step,
          personSure: m.person_certainty_percent === undefined ? s.personSure : m.person_certainty_percent / 100, strobe: m.whole_run_picture ?? s.strobe, depth: m.depth_map ?? s.depth, score: parseScore(score),
        });
        said.push(`Motion ${Object.keys(m).join(', ')}`);
      }
      if (!said.length) throw new ToolError('Name a setting to change.');
      return { summary: `Settings: ${said.join('; ')}`, refresh: Object.keys(model).length || a.foot_pod_correction !== undefined || a.zones ? 'context' : null };
    }),
  }),
  tool({
    name: 'save_gear', title: 'Add or change gear', kind: 'change',
    description: 'Adds shoes, a heart rate sensor or a foot pod with the dates it was used, or changes the one named by id. The runs take their gear by date; a run worn otherwise is set with tag_runs. A renamed pair keeps its runs and the segments that choose by it.',
    input: { id: z.string().optional(), type: z.enum(['shoes', 'hrSensor', 'footPod']).optional(), name: z.string().trim().min(1).max(120).optional(), from: day.optional().describe('the first day'), to: day.nullable().optional().describe('the last day; null: in use') },
    run: (ws, a) => ws.change('save_gear', async (folder) => {
      const gear = await readGear(folder);
      const before = gear.find((g) => g.id === a.id);
      if (a.id && !before) throw new ToolError(`No gear ${a.id}: get_settings gives it.`);
      const made = { id: before?.id ?? newGearId(), type: a.type ?? before?.type, name: a.name ?? before?.name, from: a.from ?? before?.from, to: a.to === undefined ? before?.to ?? null : a.to };
      if (!made.type || !made.name || !made.from) throw new ToolError('New gear takes a type, a name and the day it is used from.');
      if (before && made.type !== before.type) throw new ToolError('The type of gear stays: add it new.');
      if (made.to && made.to < made.from) throw new ToolError('The last day is before the first.');
      if (gear.some((g) => g.id !== made.id && g.type === made.type && g.name.toLowerCase() === made.name!.toLowerCase())) throw new ToolError(`There is a ${made.type} "${made.name}" already.`);
      const g = made as Gear;
      const others = gear.filter((x) => x.id !== g.id && x.type === g.type && x.from <= (g.to ?? '9999') && g.from <= (x.to ?? '9999'));
      await changeGear(folder, (all) => (before ? all.map((x) => (x.id === g.id ? g : x)) : [...all, g]));
      return { summary: `Gear ${before ? 'changed' : 'added'}: ${g.name}`, refresh: 'context', result: kept({ id: g.id, used_at_the_same_time: others.map((x) => x.name) }) };
    }),
  }),
  tool({
    name: 'delete_gear', title: 'Delete gear', kind: 'destructive',
    description: 'Deletes a pair of shoes, a sensor or a foot pod: its runs no longer carry it. One no longer worn is better given a last day with save_gear.',
    input: { id: z.string() },
    run: (ws, a) => ws.change('delete_gear', async (folder) => {
      const found = (await readGear(folder)).find((g) => g.id === a.id);
      if (!found) throw new ToolError(`No gear ${a.id}: get_settings gives it.`);
      await changeGear(folder, (all) => all.filter((g) => g.id !== a.id));
      return { summary: `Gear deleted: ${found.name}`, refresh: 'context' };
    }),
  }),
  tool({
    name: 'save_tag', title: 'Add or rename tags', kind: 'change',
    description: 'Adds a kind of tag ("surface") with its values, adds values to a kind, or renames a kind or a value; a renamed value is renamed on every run and in the segments that choose by it. Tagging runs: tag_runs.',
    input: { kind: z.string().trim().min(1).max(60).describe('its name or id; a name not there adds the kind'), values: z.array(z.string().trim().min(1).max(60)).max(50).optional().describe('values to add'), rename_kind_to: z.string().trim().max(60).optional(), rename_value: z.object({ from: z.string(), to: z.string().trim().min(1).max(60) }).strict().optional() },
    run: (ws, a) => ws.change('save_tag', async (folder) => {
      const file = await readRunTags(folder);
      const exists = tagKindsOf(file.dictionary).some((k) => k.id === a.kind || (k.own ?? k.name).toLowerCase() === a.kind.toLowerCase());
      if (!exists) {
        if (a.rename_kind_to || a.rename_value) kindOf(file, a.kind);
        await changeTags(folder, (f) => addKind(f, a.kind, [...new Set(a.values ?? [])], newKindId(f.dictionary)));
        return { summary: `Kind of tag added: ${a.kind}${a.values?.length ? ` (${a.values.join(', ')})` : ''}`, refresh: 'context' };
      }
      const k = kindOf(file, a.kind);
      const said: string[] = [];
      if (a.rename_value) {
        if (!(await renameTagValue(folder, k.id, a.rename_value.from, a.rename_value.to))) throw new ToolError(`No value "${a.rename_value.from}" of ${k.shown}, or "${a.rename_value.to}" is there already.`);
        said.push(`${a.rename_value.from} renamed to ${a.rename_value.to}`);
      }
      const fresh = (a.values ?? []).filter((v) => !k.values.includes(v));
      if (fresh.length) { await changeTags(folder, (f) => withKindValues(f, k.id, (all) => [...all, ...fresh])); said.push(`added ${fresh.join(', ')}`); }
      if (a.rename_kind_to !== undefined) {
        const to = a.rename_kind_to;
        if (!k.builtIn && !to) throw new ToolError('A kind of tag takes a name.');
        if (tagKindsOf(file.dictionary).some((x) => x.id !== k.id && (x.own ?? x.name).toLowerCase() === to.toLowerCase())) throw new ToolError(`There is a kind "${to}" already.`);
        await changeTags(folder, (f) => renameKind(f, k.id, to));
        said.push(`now called ${to || k.name}`);
      }
      return { summary: `Tags of ${k.shown}: ${said.join('; ') || 'nothing new'}`, refresh: 'context' };
    }),
  }),
  tool({
    name: 'delete_tag', title: 'Delete a tag', kind: 'destructive',
    description: 'Deletes a value from those to choose from (the runs tagged with it keep it), or, with no value, a kind of tag the runner added: every run loses it, and segments no longer choose by it.',
    input: { kind: z.string(), value: z.string().optional() },
    run: (ws, a) => ws.change('delete_tag', async (folder) => {
      const k = kindOf(await readRunTags(folder), a.kind);
      if (a.value !== undefined) {
        if (!k.values.includes(a.value)) throw new ToolError(`No value "${a.value}" of ${k.shown}: ${k.values.join(', ')}.`);
        await changeTags(folder, (f) => withKindValues(f, k.id, (all) => all.filter((v) => v !== a.value)));
        return { summary: `Deleted from ${k.shown}: ${a.value}`, refresh: 'context' };
      }
      if (k.builtIn) throw new ToolError(`${k.shown} is built in: its values can be deleted, not the kind.`);
      await deleteTagKind(folder, k.id);
      return { summary: `Kind of tag deleted: ${k.shown}`, refresh: 'context' };
    }),
  }),
];
