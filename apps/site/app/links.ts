/** Where the app is: app.isostride.com, or another for a preview (NEXT_PUBLIC_APP_URL at build time). */
export const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://app.isostride.com';

/** The app opened on the demo: a sample runner's two years, generated in the visitor's browser (the app reads ?demo). */
export const DEMO_URL = `${APP_URL}/?demo`;

/** The app's host as shown in the text, e.g. app.isostride.com. */
export const APP_HOST = new URL(APP_URL).host;

/** The source of the app and the site, under the MIT License. */
export const REPO_URL = 'https://github.com/isostride/isostride';

/** Where to write: a Zoho Mail mailbox at the domain (infra/mail.json). */
export const CONTACT_EMAIL = 'contact@isostride.com';

/** Radical, the tool IsoStride is modelled and checked with (the repository's .radical). */
export const RADICAL_URL = 'https://radical.tools';

/** The channel of IsoStride on YouTube. */
export const YOUTUBE_URL = 'https://www.youtube.com/@isostride';
