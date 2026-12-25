import { dateText, locale, number } from '@isostride/core/i18n';
import { technique as inLanguage } from '@isostride/core/motion';

/** A text of the screen: the English one, which is the key of the others. */
export type Text = string;
export const language = locale;
/** The words of the evaluation, which the analysis gives in English. */
export const technique = (text: string) => inLanguage(text, locale());
export const date = (time: number | string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => dateText(time, options);
export function size(bytes: number): string {
  const mega = bytes / 1e6;
  // i18n-ignore: units
  return mega >= 1000 ? `${number(mega / 1000, 1)} GB` : `${number(mega, mega < 10 ? 1 : 0)} MB`;
}
