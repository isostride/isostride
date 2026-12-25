import { z } from 'zod';
import { MAX_ITEMS, MIN_AB_INSTANCES, MIN_TREND_INSTANCES } from '@isostride/core/compare';
import { ACWR_DAYS, MARKER_DAYS } from '@isostride/core/load';
import { CURVE_MODELS, LOAD_MODELS } from '@isostride/core/settings';
import { tool } from '../tool';

/**
 * The guide to IsoStride's model for an agent: what a segment, a comparison and a statistic are, which tool answers which question, and
 * what to check before a change is called real. The limits come from the code that applies them.
 */
export const TOPICS = ['concepts', 'questions', 'method', 'pitfalls', 'models'] as const;

const GUIDE: Record<typeof TOPICS[number], string> = {
  concepts: `# Concepts
IsoStride answers one question above all: am I getting better, with like compared to like? There are two roads to an answer, and they do not meet.

**Segments and comparisons: the same stretch of running, time after time.**
- A run is one FIT file, second by second, with its laps and its context: shoes, watch, heart-rate source, temperature, workout type, tags, the form that morning, and what the Log says of its day.
- A video of a run analysed on the Motion screen is a sensor of the run, "video": its metrics (video.cadence, video.trunkLean, video.score…) stand beside the watch's own, for the few seconds it shows. An effort holds them where the video lies inside it; compare videos taken from the same side, at a like pace.
- A segment is a rule that finds the same kind of stretch in every run: a route, the fastest 5 km, every 1 km rep, easy runs whole. Conditions narrow it: only these runs, a heart rate of 140-150, after the first 20 minutes.
- An effort is one stretch the rule found in one run, with its metrics. Some are left out, with the reason.
- A comparison puts efforts side by side: up to ${MAX_ITEMS} segments and runs, or one segment split by a field (shoes, temperature, weight, a tag).
- Evened out: heart rate, cadence and most metrics follow the pace. Their values are moved to one pace before they are compared, as in the app, so that a faster effort does not read as a change of form. Pace and effort pace themselves are never evened.
- The run is the unit. Ten reps of one run are one measurement, not ten. A trend gets a verdict from ${MIN_TREND_INSTANCES} runs, two groups from ${MIN_AB_INSTANCES} runs each.
- The verdict is "change" only when the 95 % interval excludes zero and the change is larger than the noise between runs. Otherwise there is no detectable change. Too few runs: no verdict at all.

**Statistics: sums and means of the training.**
- A pivot of whole runs, the Log, the load model and the capacity by periods, shoes, workout types, tags. It knows nothing of segments: the mean pace of a month tells what was run, not how fit the runner is.

**Beside them**
- The Log: measurements (weight, resting heart rate, thresholds) and a note of a day, such as an illness.
- Fitness: what the models make of the load and of the best efforts, each with how far it can be trusted.
- The plan: workouts on days, training plans. A run is matched to the workout planned for its day.

**Metrics worth knowing.** speed is shown as a pace, lower is faster. effortPace is the pace with the hills evened out. efficiency is metres per heartbeat, higher is better at a like pace. hrDrift is how much the heart rate rises against the pace within a stretch, in percent. Which way is better for the others the runner can set: get_settings.`,

  questions: `# Which question, which tool
| The runner asks | Use |
|---|---|
| How am I doing? What is new? | get_overview, then get_fitness |
| Am I faster or more efficient than in spring? | list_segments, compare_segments on easy runs or a repeated route; view_comparison to see the course |
| Which shoes are better for me? | compare_groups on one segment, a filter of shoes on each side; view_comparison with series_by shoes first |
| Does heat, weight or fatigue slow me down? | view_comparison with series_by temperature, measured:weight or form; then compare_groups by the same cut |
| How does my heart rate go with my pace? | view_comparison with view rel, metrics speed and heartRate |
| Did I hold the intervals? | view_run with view laps, lap_end true for the heart rate; get_run for the workout planned |
| Where did I fade? What was I doing at 160 bpm? | view_run with from_s and to_s, or where; get_run_series for the course |
| Have I run this stretch before? | find_similar, then save_segment with like |
| How much did I run? By week, shoes, type? | get_statistics; list_fields gives what it takes |
| Am I training too much? Am I fresh? | get_fitness with sections form, weeks, intensity |
| What could I run for 10 km? | get_fitness (race_predictions with their range); what_if for an effort not run yet |
| My best 5 minutes, this year against last | get_pace_curve with filter and against |
| What does the chart I saved show? | list_saved, then view_comparison or get_statistics with saved |
| What should I do this week? | get_plan, get_fitness, get_log for notes of illness; changes only with the runner's word |`,

  method: `# How to analyse
1. Know the ground: get_overview for the span of the data, the notes of days and what is planned.
2. Compare like with like. Prefer a segment to whole runs of every kind. Take one that is there (list_segments); if none fits, try a rule with save_segment and preview true, and keep it only if it finds enough runs.
3. Look: view_comparison over time. How many runs, from when, does one device measure it all? can_be_split_by names the fields that differ between the efforts.
4. Judge: compare_segments for a change over time, compare_groups for two groups. Read the verdict and the warnings.
5. Doubt: before you give a reason, test the other ones. Split by shoes, temperature, heartRateSource, device or form (see pitfalls) and see whether the difference stays.
6. Look into what stands out: get_run or view_run for an odd effort, get_log for that day.
7. Answer: the figure with its unit, the number of runs, the verdict, and what else could explain it. If the verdict says no detectable change, say that, not "a slight improvement".
8. Offer to keep it: save_comparison or save_pivot put the same view in the app, where the runner sees the chart.`,

  pitfalls: `# Pitfalls, and how to check each
- **Heat.** It raises the heart rate and slows the pace. Summer against winter is a test of the weather: split by temperature, or take a filter of like temperatures on both sides.
- **Shoes.** They change the ground contact, the step and often the pace: split by shoes.
- **Another watch or sensor.** Wrist and strap, two watches, with and without a foot pod measure differently. compare_segments keeps each device its own series: do not join them. Split by device or heartRateSource.
- **Time itself.** Old shoes in spring and new ones in autumn: the difference holds half a year of training. compare_groups warns when the groups do not interleave in time.
- **Fatigue.** The same route after a hard week is another test. Split by form or load7.
- **Where in the run.** The heart rate lags for the first minutes and drifts in the last. Compare stretches of the same place: in_run_time of save_segment.
- **Hills.** Use effortPace where the ground differs.
- **Few runs.** Below ${MIN_TREND_INSTANCES} runs (${MIN_AB_INSTANCES} a side for groups) there is no verdict: say how many there are.
- **Many metrics at once.** Of twenty metrics tested at 95 %, one stands out by chance. Name the metric the question is about first, and treat the rest as hints.
- **A correlation is no cause.** view rel shows two metrics moving together; both may follow the pace.
- **A period not over.** This week and this month are partial: do not compare their sums with whole ones.
- **No value is not zero.** A run without a sensor has no heart rate and may have an estimated load.
- **Illness and breaks.** Notes of days in get_log explain more dips than any model.`,

  models: `# The load and the fitness models
- **Load** of a run, by the model the runner chose (get_settings): ${LOAD_MODELS.map((m) => `${m.name}: ${m.about}`).join('; ')}. The numbers of two models do not compare.
- **Fitness** and **fatigue** are exponentially weighted means of the daily load, slow and fast (by their days in get_settings). **Form** of a morning is the fitness less the fatigue of the day before. They know the load only: not sleep, illness or strength work.
- **Acute to chronic ratio**: the load of ${ACWR_DAYS[0]} days against ${ACWR_DAYS[1]}. A hint of a sharp rise, not a prediction of an injury.
- **Critical speed** (and D′, the metres one can run above it) comes from the best efforts of 2-20 minutes in ${MARKER_DAYS} days. Without all-out efforts in that time it is too low, and so are the predictions and VDOT that rest on it.
- **Race predictions** by the model chosen: ${CURVE_MODELS.map((m) => `${m.name}: ${m.about}`).join('; ')}. They suppose training for the distance.
- **VO2max** is estimated from the heart rate and the pace, or from the resting and the highest heart rate: rough, its course worth more than its value.
- **Trust** stands beside each figure: ok, rough (an assumption is in doubt), no (one does not hold), nodata. get_fitness with sections models lists every assumption and how it was checked. Give the trust with the number, and what would raise it.
- what_if asks the models a question and changes nothing.

This is training data, not medical advice.`,
};
/** The whole guide, or a part of it. */
export const guideText = (topic?: typeof TOPICS[number]): string => (topic ? GUIDE[topic] : TOPICS.map((t) => GUIDE[t]).join('\n\n'));

export const guideTools = [
  tool({
    name: 'get_guide', title: 'How to analyse with IsoStride', kind: 'read',
    description: 'Read this before you analyse: what runs, segments, efforts, comparisons and statistics are here, which tool answers which question, how to go from a question to an answer with its certainty, the pitfalls (heat, shoes, another watch) and how to check them, and what the fitness models suppose.',
    input: { topic: z.enum(TOPICS).optional().describe('one part of it; the whole by default') },
    run: async (_ws, a) => guideText(a.topic),
  }),
];
