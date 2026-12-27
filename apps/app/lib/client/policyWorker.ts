/**
 * Makes a worker whose address carries a hash of the policy of the host (infra/csp.json).
 * A worker runs under the policy its own script came with, and a browser keeps that script, policy and all, for a year;
 * the script that starts every worker is the same from build to build, so without this a changed policy never reaches it.
 * The bundler finds a worker only when written as `new Worker(new URL(…, import.meta.url))`, so the address is
 * changed where the worker is made, and only while `make` runs.
 */
export function withPolicy(make: () => Worker): Worker {
  const Plain = globalThis.Worker;
  globalThis.Worker = new Proxy(Plain, {
    construct(target, [url, options]: [string | URL, WorkerOptions?]) {
      const address = new URL(url);
      address.searchParams.set('policy', process.env.NEXT_PUBLIC_POLICY ?? '');
      return new target(address, options);
    },
  });
  try { return make(); } finally { globalThis.Worker = Plain; }
}
