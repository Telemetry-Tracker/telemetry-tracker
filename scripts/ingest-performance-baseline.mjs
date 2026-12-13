import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
// The fixture writes only to the same disposable local database as the phase 1 baseline.
const database = new URL(process.env.DATABASE_URL);
assert.equal(database.protocol, 'postgresql:');
assert.equal(database.hostname, '127.0.0.1');
assert.equal(database.pathname, '/telemetry_audit_baseline');
assert.equal(process.env.NODE_ENV, 'test');

const build = pathToFileURL(resolve(process.argv[2] ?? 'apps/api/dist') + '/');
const { prisma } = await import(new URL('lib/db.js', build));
const { createProjectApiKey } = await import(new URL('lib/create-project-api-key.js', build));
const { createAlertRule } = await import(new URL('lib/alert-rules.js', build));
const { scrubIngestEventFields } = await import(new URL('lib/ingest-pii-scrub.js', build));
const { createApp } = await import(new URL('app.js', build));
const app = await createApp();
const url = await app.listen({ host: '127.0.0.1', port: 0 });
const event = {
  app: 'bench-web',
  name: 'checkout.success',
  environment: 'production',
  platform: 'web',
  release: '2.0.1',
  user_id: 'person@example.invalid',
  session_id: 'synthetic-session',
  anonymous_id: 'synthetic-anon',
  sdk_version: '1.0',
  properties: {
    order: 'demo',
    email: 'person@example.invalid',
    sensitive_fixture: 'private',
    context: { value: 42, items: [1, 2, 3], message: 'hello' },
  },
};
const denyKeys = ['sensitive_fixture'];
const warmup = 8;
const concurrency = 4;
const tag = randomUUID();

function timeStage(n, operation) {
  const started = performance.now();
  for (let i = 0; i < n; i++) operation();
  return Number(((performance.now() - started) / n * 1000).toFixed(2));
}

const serialized = JSON.stringify({ events: Array.from({ length: 100 }, () => event) });
console.log(JSON.stringify({ profile: {
  parseUs100: timeStage(2000, () => JSON.parse(serialized)),
  scrubUs100: timeStage(2000, () => {
    for (let i = 0; i < 100; i++) scrubIngestEventFields(event, process.env, { denyKeys });
  }),
} }));

try {
  for (const enabled of [false, true]) {
    const org = await prisma.organization.create({
      data: { name: 'Phase 3 benchmark', plan_tier: 'BUSINESS' },
    });
    try {
      const project = await prisma.project.create({ data: {
        name: 'Phase 3',
        slug: 'phase3',
        organization_id: org.id,
        pii_scrub_settings: { denyKeys },
      } });
      const key = await createProjectApiKey(prisma, project.id, { name: 'Benchmark' });
      assert.ok(key.ok);
      const webhook = await prisma.projectWebhook.create({
        data: { project_id: project.id, url: 'https://synthetic.example.invalid/alert' },
      });
      if (enabled) {
        const rule = await createAlertRule(prisma, project.id, {
          name: 'Synthetic checkout rule',
          destinationIds: [webhook.id],
          conditions: [{
            type: 'EVENT_RECEIVED',
            app: event.app,
            eventName: event.name,
            environment: event.environment,
          }],
        });
        assert.ok(rule.ok, JSON.stringify(rule));
      }

      let total = 0;
      for (const size of [10, 100]) {
        let sample = 0;
        async function send() {
          const sequence = sample++;
          const events = Array.from({ length: size }, (_, i) => ({
            ...event,
            notification_key: createHash('sha256').update(`${tag}:${size}:${sequence}:${i}`).digest('hex'),
          }));
          const start = performance.now();
          const response = await fetch(url + '/ingest/batch', {
            method: 'POST',
            headers: { authorization: `Bearer ${key.key.fullKey}`, 'content-type': 'application/json' },
            body: JSON.stringify({ events }),
            signal: AbortSignal.timeout(30_000),
          });
          const content = await response.text();
          assert.equal(response.status, 204, content);
          return performance.now() - start;
        }

        for (let i = 0; i < warmup; i++) await send();
        // Drain best-effort SQL from the warm-up.
        await new Promise(resolve => setTimeout(resolve, 150));
        await prisma.$queryRaw`SELECT pg_stat_statements_reset()::text`;
        const n = size === 10 ? 100 : 60;
        const times = [];
        const cpu = process.cpuUsage();
        const started = performance.now();
        await Promise.all(Array.from({ length: concurrency }, async () => {
          for (let i = 0; i < n / concurrency; i++) times.push(await send());
        }));
        const rps = n * 1000 / (performance.now() - started);
        const spent = process.cpuUsage(cpu);
        total += (warmup + n) * size;
        await new Promise(resolve => setTimeout(resolve, 150));
        const sql = await prisma.$queryRaw`
          SELECT calls::integer AS calls, total_exec_time AS ms, query
          FROM pg_stat_statements
          WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
          ORDER BY calls DESC
        `;
        times.sort((a, b) => a - b);
        console.log(JSON.stringify({
          enabled, size, n,
          p50: times[Math.ceil(n * 0.50) - 1],
          p95: times[Math.ceil(n * 0.95) - 1],
          p99: times[Math.ceil(n * 0.99) - 1],
          rps, eventsPerSecond: rps * size,
          cpuMs: (spent.user + spent.system) / 1000,
          sql,
        }));
      }

      const rows = await prisma.event.count({ where: { project_id: project.id } });
      const usage = await prisma.usageMonthly.aggregate({
        where: { project_id: project.id }, _sum: { ingest_units: true },
      });
      const alerts = await prisma.alertEvent.count({
        where: { project_id: project.id, dedupe_key: { startsWith: 'immediate:event:' } },
      });
      const outbox = await prisma.alertWebhookDelivery.count({
        where: { project_id: project.id, status: 'PENDING' },
      });
      const expectedNotifications = enabled ? total : 0;
      assert.deepEqual(
        [rows, usage._sum.ingest_units, alerts, outbox],
        [total, total, expectedNotifications, expectedNotifications],
      );
      console.log(JSON.stringify({ enabled, total, rows, units: usage._sum.ingest_units, alerts, outbox }));
    } finally {
      await prisma.organization.delete({ where: { id: org.id } });
    }
  }
} finally {
  await app.close();
  await prisma.$disconnect();
}
