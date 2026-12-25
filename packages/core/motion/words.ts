/** The words of the evaluation, which it gives in English, in the language asked for. */
import { plTechnique, plTemplates } from './words-pl';

const templates = plTemplates.map(([from, to]) => ({
  pattern: new RegExp(`^${from.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replaceAll('{}', '(.+?)')}$`), to,
}));

export function technique(text: string, into: 'en' | 'pl'): string {
  // What the evaluation calls the length of a stride is the reach of a foot around the hips
  if (into === 'en') return text === 'Stride length' ? 'Reach of the foot' : text;
  const exact = plTechnique[text];
  if (exact) return exact;
  for (const { pattern, to } of templates) {
    const found = text.match(pattern);
    if (found) return found.slice(1).reduce((said, part) => said.replace('{}', part), to);
  }
  return text;
}
