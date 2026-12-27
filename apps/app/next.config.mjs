import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildInfo } from './build-info.mjs';

/** The policy the app's host sends, for the addresses of the workers (lib/client/policyWorker.ts). */
const policy = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../infra/csp.json'), 'utf8')).app;

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  images: { unoptimized: true },
  reactStrictMode: true,
  // The logic shared with the MCP server, TypeScript as the app's own.
  transpilePackages: ['@isostride/core'],
  // The version, commit and date of the build, for the app and the files it writes.
  env: { ...buildInfo(), NEXT_PUBLIC_POLICY: createHash('sha256').update(policy).digest('hex').slice(0, 12) },
  // Production builds use their own folder so they never disturb a running dev server.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The dev server opened from another device of the network (a phone): its address, e.g. NEXT_DEV_ORIGINS=192.168.1.55.
  allowedDevOrigins: (process.env.NEXT_DEV_ORIGINS ?? '').split(',').filter(Boolean),
};
export default nextConfig;
