// Run against npm tarballs built under the project runtime, under a separate consumer Node.
// No publishing, production network requests, workspace symlinks or SDK source imports.
import { mkdtempSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const source = resolve(process.argv[2]);
const packages = ['core', 'node', 'next', 'react-native', 'vite-plugin'];
const packs = packages.map((name) => {
  const matches = readdirSync(source).filter((file) => file.startsWith(`telemetry-tracker-${name}-`) && /-\d+\.\d+\.\d+.*\.tgz$/.test(file));
  assert.equal(matches.length, 1, `Expected one tarball for ${name}`);
  return join(source, matches[0]);
});
const dir = mkdtempSync(join(tmpdir(), 'tt-sdk-consumer-'));
try {
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  // Peer frameworks are not bundled; use the actual React 18 runtime for Next's import.
  // Other peer hosts (Next, Vite, Metro) have separate framework/runtime requirements.
  execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--legacy-peer-deps', ...packs, 'react@18.3.1'], { cwd: dir, stdio: 'inherit' });
  writeFileSync(join(dir, 'consumer.mjs'), `
import assert from 'node:assert/strict';
import { getAnonymousId } from '@telemetry-tracker/core';
import { createWebAnalytics } from '@telemetry-tracker/core/web-analytics';
import { init, flush, middleware } from '@telemetry-tracker/node';
import { shutdown } from '@telemetry-tracker/next';
import { safeRequestPath } from '@telemetry-tracker/next/server';
import { buildBundleRelease } from '@telemetry-tracker/react-native';
import { telemetrySourceMaps } from '@telemetry-tracker/vite-plugin';
assert.equal(typeof getAnonymousId(), 'string');
assert.equal(typeof init, 'function');
assert.equal(typeof middleware(), 'function');
await flush();
const analytics = createWebAnalytics({ apiOrigin: 'http://localhost:3001', projectId: '00000000-0000-0000-0000-000000000001', routeIds: ['home'], enabled: () => false });
assert.equal(await analytics.recordPageView('home'), 'skipped');
assert.equal(safeRequestPath('/example?private=yes'), '/example');
assert.equal(buildBundleRelease('1.0', 'bundle id'), '1.0+bundle%20id');
assert.equal(telemetrySourceMaps({ enabled: false }).name, 'telemetry-source-maps');
shutdown();
console.log('Packed ESM public entry points passed on ' + process.version);
`);
  // Keep the existing CommonJS compatibility path: dynamic import, not require().
  writeFileSync(join(dir, 'consumer.cjs'), `
const assert = require('node:assert/strict');
(async () => { const sdk = await import('@telemetry-tracker/node'); assert.equal(typeof sdk.init, 'function'); await sdk.flush(); console.log('Packed dynamic import from CommonJS passed on ' + process.version); })().catch(error => { console.error(error); process.exitCode = 1; });
`);
  for (const script of ['consumer.mjs', 'consumer.cjs']) execFileSync(process.execPath, [script], { cwd: dir, stdio: 'inherit', timeout: 30000 });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
