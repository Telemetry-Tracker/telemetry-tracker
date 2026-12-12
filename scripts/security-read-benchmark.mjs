import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const database = new URL(process.env.DATABASE_URL);
assert.equal(database.hostname, "127.0.0.1");
assert.equal(database.pathname, "/telemetry_security_perf");
assert.equal(process.env.NODE_ENV, "test");
const fixedTime = Number(process.env.SECURITY_BENCH_NOW_MS);
assert.ok(Number.isFinite(fixedTime));
// Pin relative date filters, while elapsed latency uses the monotonic clock.
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length === 0 ? [fixedTime] : args));
  }
  static now() {
    return fixedTime;
  }
};
console.info = () => {};

const { project, organization, session } = JSON.parse(readFileSync(process.argv[3]));
const { createApp } = await import(pathToFileURL(resolve(process.argv[2], "app.js")));
const { prisma } = await import(pathToFileURL(resolve(process.argv[2], "lib/db.js")));
const app = await createApp();
try {
  await prisma.userSession.update({ where: { id: session }, data: { expires_at: new Date("2099-01-01") } });
  await app.ready();
  const routes = [
    "/api/events?range=7d&view=grouped&pageSize=20",
    "/api/overview?range=7d",
    "/api/meta/dashboard-bootstrap",
    "/api/meta/session-context",
  ];
  const headers = {
    authorization: `Bearer ${session}`,
    "x-project-id": project,
    "x-organization-id": organization,
  };
  const rounds = 100;
  const durations = [];
  const hash = createHash("sha256");
  async function read(url, record = false) {
    const start = performance.now();
    const res = await app.inject({ url, headers });
    assert.equal(res.statusCode, 200);
    if (record) durations.push(performance.now() - start);
    return res.body;
  }
  for (const route of routes) hash.update(await read(route));
  for (let i = 0; i < 10; i++) {
    await Promise.all(routes.map((url) => read(url)));
  }
  global.gc();
  const rssBefore = process.memoryUsage().rss;
  const cpu = process.cpuUsage();
  const start = performance.now();
  for (let i = 0; i < rounds; i++) {
    await Promise.all(routes.map((url) => read(url, true)));
  }
  const elapsed = performance.now() - start;
  const { user, system } = process.cpuUsage(cpu);
  const rssAfter = process.memoryUsage().rss;
  durations.sort((a, b) => a - b);
  const percentile = (fraction) => durations[Math.ceil(durations.length * fraction) - 1].toFixed(2);
  process.stdout.write(JSON.stringify({
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    requestsPerSecond: (durations.length * 1000 / elapsed).toFixed(1),
    cpuMs: ((user + system) / 1000).toFixed(1),
    rssBeforeMiB: (rssBefore / 2 ** 20).toFixed(1),
    rssAfterMiB: (rssAfter / 2 ** 20).toFixed(1),
    signature: hash.digest("hex"),
  }) + "\n");
} finally {
  await app.close();
  await prisma.$disconnect();
}
