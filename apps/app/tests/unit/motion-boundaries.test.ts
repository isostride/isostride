import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import csp from '../../../../infra/csp.json';

const ROOT = path.resolve(__dirname, '../..'), CORE = path.resolve(ROOT, '../../packages/core/motion');
const sources = [CORE, path.join(ROOT, 'app/motion'), path.join(ROOT, 'workers/motion')].flatMap(dir => fs.readdirSync(dir).filter(f => /\.tsx?$/.test(f))
  .map(f => ({ name: `${path.basename(path.dirname(dir))}/${path.basename(dir)}/${f}`, text: fs.readFileSync(path.join(dir, f), 'utf8') })));

/** The addresses a network is asked for, one after another, when none answers. */
async function asked(env: string): Promise<string[]> {
  vi.resetModules();
  vi.stubEnv('NODE_ENV', env);
  vi.stubGlobal('location', { href: 'https://app.isostride.com/motion' });
  vi.stubGlobal('caches', { open: async () => ({ match: async () => undefined }) });
  const seen: string[] = [];
  vi.stubGlobal('fetch', async (...args: unknown[]) => { expect(args).toHaveLength(1); seen.push(String(args[0])); return { ok: false, status: 404 }; });
  const { loadModel, MODELS } = await import('@isostride/core/motion');
  for (const name of Object.keys(MODELS) as (keyof typeof MODELS)[]) await expect(loadModel(name, () => undefined)).rejects.toThrow('HTTP 404');
  return seen;
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Networks from the app's host", () => {
  it('Only the networks are fetched, from the host of the app, and nothing is sent', async () => {
    const seen = await asked('production');
    expect(seen).toHaveLength(3);
    for (const url of seen) expect(url).toMatch(/^\/models\/[\w.-]+\.onnx$/);
    expect(sources.filter(s => /\bfetch\(/.test(s.text)).map(s => s.name)).toEqual(['core/motion/models.ts']);
    for (const { name, text } of sources) expect(text, name).not.toMatch(/WebSocket|EventSource|sendBeacon|XMLHttpRequest/);
    expect(csp.app).not.toMatch(/huggingface/);
  });

  it('The public copies, each of one version, are for the developer alone', async () => {
    const copies = (await asked('development')).filter(url => !url.startsWith('/models/'));
    expect(copies.length).toBeGreaterThanOrEqual(3);
    for (const url of copies) expect(url).toMatch(/^https:\/\/huggingface\.co\/[\w./-]+\/resolve\/[0-9a-f]{40}\//);
  });

  it('The policy of the app lets the networks run and a video of the folder play', async () => {
    expect(csp.app).toMatch(/script-src [^;]*'wasm-unsafe-eval'/);
    expect(csp.app).toMatch(/media-src [^;]*blob:/);
    // A browser keeps a worker's script with the policy it came with: another policy gives the worker another address
    const { default: config } = (await import(pathToFileURL(path.join(ROOT, 'next.config.mjs')).href)) as { default: { env: Record<string, string> } };
    expect(config.env.NEXT_PUBLIC_POLICY).toBe(createHash('sha256').update(csp.app).digest('hex').slice(0, 12));
    vi.stubEnv('NEXT_PUBLIC_POLICY', 'abc');
    class Stub { constructor(readonly url: URL, readonly options?: WorkerOptions) {} }
    vi.stubGlobal('Worker', Stub);
    const { withPolicy } = await import('@/lib/client/policyWorker');
    const made = withPolicy(() => new Worker(new URL('https://app.isostride.com/w.js#params=1'), { type: 'module' })) as unknown as Stub;
    expect([made.url.href, made.options]).toEqual(['https://app.isostride.com/w.js?policy=abc#params=1', { type: 'module' }]);
    expect(globalThis.Worker).toBe(Stub);
    for (const file of ['app/motion/client.ts', 'lib/client/worker.ts']) expect(fs.readFileSync(path.join(ROOT, file), 'utf8'), file).not.toMatch(/(?<!withPolicy\(\(\) => )new Worker\(/);
    // A deploy removes what the export has not: the networks stay
    expect(fs.readFileSync(path.join(ROOT, '../../.github/workflows/deploy.yml'), 'utf8')).toMatch(/APP_BUCKET \}\}" --delete [^\n]*--exclude "models\/\*"/);
  });
});

describe('Depth stays a picture', () => {
  it('Only what makes the videos uses the depth network, never what measures', () => {
    expect(sources.filter(s => /from '\.\/depth'|loadModel\('depth'/.test(s.text)).map(s => s.name).sort()).toEqual(['workers/motion/depth.ts', 'workers/motion/motion.worker.ts']);
    for (const { name, text } of sources.filter(s => s.name.startsWith('core/motion/') && !s.name.endsWith('models.ts'))) expect(text, name).not.toMatch(/onnxruntime|DepthEstimator/);
  });
});
