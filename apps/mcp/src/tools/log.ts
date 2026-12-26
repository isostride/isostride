import { z } from 'zod';
import { changeMeasurements } from '@isostride/core/edit';
import { weeksOf } from '@isostride/core/log';
import { complianceOf, estimate, matchRuns, mondayOfDay, readPlan, todayDay, type DoneRun } from '@isostride/core/plan';
import {
  DAY_NOTE_MAX, FROM_RUNS, LOG_ZONE_METRICS, MEASURED_KINDS, MEASURE_RANGES, MEASURE_WORDS, addDays, parseMeasurements, readDayNotes, sameEntry, sortBoundaries, withMeasurement, withoutMeasurement, writeDayNote, type Measurement,
} from '@isostride/core/settings';
import { day, tool } from '../tool';
import { clock, kept, paceOf, plannedRow, round, runRow } from '../words';
import { ToolError, dayOfRun } from '../workspace';

/** A measurement in words: its value in its unit. */
export function measurementRow(m: Measurement) {
  const value = m.value === null ? 'from the runs' : m.kind === 'thresholdPace' ? paceOf(m.value as number) : m.value;
  return kept({ day: m.day, kind: m.kind, name: m.kind === 'zones' ? `Zones of ${m.metric}` : MEASURE_WORDS[m.kind], metric: m.metric, value, note: m.note });
}

export const logTools = [
  tool({
    name: 'get_log', title: 'The Log', kind: 'read',
    description: 'The training calendar week by week, the latest first: each week whole, from its Monday; each day with its runs, the workouts planned and how they went, the note of the day and the measurements.',
    input: { from: day.optional().describe('four weeks back by default'), to: day.optional().describe('today by default; a later day shows the plan ahead') },
    run: async (ws, a) => {
      const today = todayDay();
      if (a.from && a.from > (a.to ?? today)) throw new ToolError('The first day is after the last.');
      // Whole weeks, as the app sums them: a week cut at the days asked for was given with a part of its runs and distance.
      const from = mondayOfDay(a.from ?? addDays(a.to ?? today, -27));
      const sunday = addDays(mondayOfDay(a.to ?? today), 6);
      const to = !a.to || a.to >= today ? a.to ?? today : sunday < today ? sunday : today;
      const [all, settings, plan, notes] = await Promise.all([ws.runs(), ws.settings(), readPlan(ws.folder), readDayNotes(ws.folder)]);
      const anchors = await ws.anchors(settings);
      const runs = all.filter((r) => { const d = dayOfRun(r); return d >= from && d <= to; });
      const weeks = weeksOf(runs, today, from, to).filter((w) => w.start <= to && addDays(w.start, 6) >= from);
      return weeks.map((w) => kept({
        week_from: w.start, current: w.current || null, runs: w.count, km: round(w.distance / 1000, 1), time: clock(w.duration), heart_rate: round(w.heartRate),
        days: w.days.filter((d) => d.date >= from && d.date <= to).flatMap((d) => {
          const planned = plan.schedule.filter((p) => p.day === d.date);
          const done: DoneRun[] = d.runs.map((r) => ({ id: r.id, day: d.date, distance: r.distance, duration: r.duration, laps: r.laps }));
          const matched = matchRuns(planned, done, anchors);
          const measured = (settings.measurements ?? []).filter((m) => m.day === d.date);
          if (!d.runs.length && !planned.length && !notes[d.date] && !measured.length) return [];
          return [kept({
            day: d.date, note: notes[d.date], runs: d.runs.map(runRow),
            planned: planned.map((p) => { const run = matched.get(p.id) ?? null; const c = complianceOf(p, estimate(p.workout, anchors), run, today); return kept({ ...plannedRow(p, anchors), status: c.status, of_the_plan_percent: c.ratio === null ? null : round(c.ratio * 100), done_as: run?.id }); }),
            measurements: measured.map(measurementRow),
          })];
        }),
      }));
    },
  }),
  tool({
    name: 'set_day_note', title: 'Note of a day', kind: 'change',
    description: 'Writes the note of a day in the Log ("ill today", "no sleep"), over the one it had. An empty text removes it. A note on one run goes to tag_runs.',
    input: { day, text: z.string().max(DAY_NOTE_MAX) },
    run: (ws, a) => ws.change('set_day_note', async (folder) => {
      await writeDayNote(folder, a.day, a.text);
      return { summary: a.text.trim() ? `Note of ${a.day}: ${a.text.trim().slice(0, 80)}` : `Note of ${a.day} removed`, refresh: null };
    }),
  }),
  tool({
    name: 'set_measurement', title: 'Record a measurement', kind: 'change',
    description: `Records a value of the runner from a day on: ${MEASURED_KINDS.map((k) => `${k} (${k === 'thresholdPace' ? 's/km' : k === 'thresholdPower' ? 'W' : k === 'vo2max' ? 'ml/kg/min' : k === 'weight' ? 'kg' : 'bpm'}, ${MEASURE_RANGES[k].join('–')})`).join(', ')}; or the zones of a metric. The loads of the runs from that day are computed by it. A second entry of a kind on a day replaces the first.`,
    input: {
      day, kind: z.enum([...MEASURED_KINDS, 'zones']),
      value: z.number().nullable().optional().describe(`the value in its unit; null leaves ${FROM_RUNS.join(', ')} to the runs`),
      zones: z.object({
        metric: z.enum(LOG_ZONE_METRICS),
        boundaries: z.array(z.number()).max(10).optional().describe('between the zones, Z1 up, in the metric\'s unit (speed and effortPace as s/km)'),
        shares: z.object({ of: z.enum(['maxHr', 'hrReserve', 'lthr', 'thresholdPace', 'thresholdPower']), percent: z.array(z.number()).max(10) }).optional().describe('or as percent of a measured value, which they then follow'),
      }).optional(),
      note: z.string().max(200).optional().describe('how it was measured'),
    },
    run: (ws, a) => ws.change('set_measurement', async (folder) => {
      const raw = a.kind === 'zones'
        ? { day: a.day, kind: 'zones', metric: a.zones?.metric, value: a.zones?.shares ? { of: a.zones.shares.of, shares: a.zones.shares.percent } : a.zones?.boundaries, note: a.note }
        : { day: a.day, kind: a.kind, value: a.value, note: a.note };
      // Read by the app's own reader: what it would not take from the file is said here instead.
      const [m] = parseMeasurements([raw], sortBoundaries);
      if (!m) {
        if (a.kind === 'zones') throw new ToolError('Zones take a metric with its boundaries, or shares of a value that metric is tied to.');
        const [lo, hi] = MEASURE_RANGES[a.kind as keyof typeof MEASURE_RANGES];
        throw new ToolError(a.value === null || a.value === undefined ? `${a.kind} takes a value.` : `${a.kind} lies between ${lo} and ${hi}: ${a.value} does not.`);
      }
      await changeMeasurements(folder, (all) => withMeasurement(all, m));
      return { summary: `${measurementRow(m).name} of ${a.day}: ${JSON.stringify(measurementRow(m).value)}`, refresh: 'context' };
    }),
  }),
  tool({
    name: 'delete_measurement', title: 'Delete a measurement', kind: 'destructive',
    description: 'Takes an entry of a measurement off its day; the value before it holds again.',
    input: { day, kind: z.enum([...MEASURED_KINDS, 'zones']), metric: z.string().optional().describe('for zones: whose') },
    run: (ws, a) => ws.change('delete_measurement', async (folder) => {
      const of = { day: a.day, kind: a.kind, metric: a.metric, value: null } as Measurement;
      const found = ((await ws.settings()).measurements ?? []).find((m) => sameEntry(m, of));
      if (!found) throw new ToolError(`No ${a.kind} on ${a.day}.`);
      await changeMeasurements(folder, (all) => withoutMeasurement(all, found));
      return { summary: `${measurementRow(found).name} of ${a.day} deleted`, refresh: 'context' };
    }),
  }),
];
