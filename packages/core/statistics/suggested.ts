import { msg } from '@isostride/core/i18n';

/**
 * The pivots suggested under the saved ones (as Compare suggests its analyses): a few the runner may keep
 * with a click, each a link of Analysis; gone from the suggestions while it is saved.
 */
export interface PivotSuggestion {
  key: string;
  name: string;
  about: string;
  query: string;
}

// i18n-ignore: the links of Analysis, not texts
const Q = { weekly: 'rows=week&values=runs.count,distance.sum,duration.sum,load.sum', shoes: 'rows=month&cols=shoes&values=distance.sum', body: 'rows=month&values=weight.mean,weight.change,restHr.mean', effort: 'rows=month&values=hr.mean,pace.mean,distance.sum', years: 'rows=year,month&values=distance.sum,load.sum', types: 'rows=workoutType&values=runs.count,distance.sum,hr.mean,pace.mean', fitness: 'rows=month&values=fitness.last,form.last,load.sum', capacity: 'rows=month&values=cs.last,cp.last,vdot.last' };

export const PIVOT_SUGGESTIONS: readonly PivotSuggestion[] = [
  { key: 'weekly', name: msg('Weekly training'), about: msg('Runs, distance, time and load, week by week.'), query: Q.weekly },
  { key: 'shoes', name: msg('Distance by shoes'), about: msg('The distance each pair of shoes ran, month by month.'), query: Q.shoes },
  { key: 'body', name: msg('Body by month'), about: msg('Mean weight, its change and the resting heart rate, month by month.'), query: Q.body },
  { key: 'effort', name: msg('Heart rate and pace'), about: msg('Mean heart rate and pace, and the distance run, month by month.'), query: Q.effort },
  { key: 'years', name: msg('Years in months'), about: msg('Distance and load of each year, folded into its months.'), query: Q.years },
  { key: 'types', name: msg('Workout types'), about: msg('How often, how far and how hard each type of workout was.'), query: Q.types },
  { key: 'fitness', name: msg('Fitness by month'), about: msg('Fitness and form at the end of each month, and the load that made them.'), query: Q.fitness },
  { key: 'capacity', name: msg('Capacity by month'), about: msg('Critical pace and power, and VDOT, at the end of each month.'), query: Q.capacity },
];

/** The id a suggestion is saved under, so it is not suggested again while kept. */
// i18n-ignore: an id, not a text
export const pivotSuggestionId = (key: string) => `pv-s-${key}`;
