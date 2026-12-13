// One file with everything in it: the server runs with Node alone, from the repository or from a package.
import { chmod, readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const { version } = JSON.parse(await readFile(new URL('package.json', import.meta.url), 'utf8'));
const outfile = new URL('dist/isostride-mcp.mjs', import.meta.url).pathname;
await build({
  entryPoints: [new URL('src/main.ts', import.meta.url).pathname],
  outfile, bundle: true, platform: 'node', target: 'node22', format: 'esm', legalComments: 'linked', logLevel: 'warning',
  define: { 'process.env.NEXT_PUBLIC_APP_VERSION': JSON.stringify(version), 'process.env.NODE_ENV': '"production"' },
  // Packages inside written as CommonJS ask for Node's own modules with require().
  banner: { js: "#!/usr/bin/env node\nimport { createRequire as __isostrideRequire } from 'node:module';\nconst require = __isostrideRequire(import.meta.url);" },
});
await chmod(outfile, 0o755);
