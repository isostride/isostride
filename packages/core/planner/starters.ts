import { msg, t } from '@isostride/core/i18n';
import { newId, type Section, type Workout } from '@isostride/core/plan';

/**
 * The workouts an empty library may start with (the model's suggestion: a few ready workouts, an easy run, a
 * tempo run, intervals and a long run); their lengths and intensities the model's choice,
 * held by the runner's zones. Their names and descriptions are written in the language in use when added.
 */
const STARTERS: { name: string; description: string; sections: Section[] }[] = [
  { name: msg('Easy run'), description: msg('Easy, conversational: heart rate zone 2.'), sections: [{ kind: 'run', target: 'time', value: 2700, intensity: { metric: 'hr', zone: 2 } }] },
  {
    name: msg('Tempo run'), description: msg('20 minutes comfortably hard, at the threshold heart rate.'), sections: [
      { kind: 'warmup', target: 'time', value: 900, intensity: { metric: 'hr', zone: 1 } },
      { kind: 'run', target: 'time', value: 1200, intensity: { metric: 'hr', zone: 4 } },
      { kind: 'cooldown', target: 'time', value: 600, intensity: { metric: 'hr', zone: 1 } },
    ],
  },
  {
    name: msg('Intervals 6 × 1 km'), description: msg('Six fast kilometres in pace zone 5, two minutes easy between.'), sections: [
      { kind: 'warmup', target: 'time', value: 900, intensity: { metric: 'hr', zone: 1 } },
      { repeat: 6, steps: [{ kind: 'run', target: 'distance', value: 1000, intensity: { metric: 'pace', zone: 5 } }, { kind: 'recovery', target: 'time', value: 120, intensity: { metric: 'hr', zone: 1 } }] },
      { kind: 'cooldown', target: 'time', value: 600, intensity: { metric: 'hr', zone: 1 } },
    ],
  },
  { name: msg('Long run'), description: msg('Long and easy: heart rate zone 2.'), sections: [{ kind: 'run', target: 'time', value: 5400, intensity: { metric: 'hr', zone: 2 } }] },
];

/** The starter workouts, new ones of the library, in the language in use. */
export const starterWorkouts = (): Workout[] => STARTERS.map((s) => ({ id: newId('w'), name: t(s.name), description: t(s.description), sport: 'run', sections: structuredClone(s.sections) }));
