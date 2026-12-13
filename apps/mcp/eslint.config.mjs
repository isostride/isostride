import app from '../../apps/app/eslint.config.mjs';

/** The same lint as the app's, without the built server; what browsers support is not its concern: it runs in Node. */
const config = [{ ignores: ['dist/**'] }, ...app, { rules: { 'compat/compat': 'off' } }];
export default config;
