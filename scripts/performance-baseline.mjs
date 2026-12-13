// Run against a fresh, migrated PostgreSQL database on loopback. See PERFORMANCE_AUDIT.md.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

const database = new URL(process.env.DATABASE_URL);
assert.equal(database.protocol, 'postgresql:');
assert.equal(database.hostname, '127.0.0.1');
assert.equal(database.pathname, '/telemetry_audit_baseline');
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.HEALTH_CHECK_DATABASE, 'true');

const { prisma } = await import('../apps/api/dist/lib/db.js');
const { createProjectApiKey } = await import('../apps/api/dist/lib/create-project-api-key.js');
const { createApp } = await import('../apps/api/dist/app.js');

async function seed() {
  const [settings] = await prisma.$queryRaw`SELECT current_setting('TimeZone') AS timezone`;
  assert.equal(settings.timezone, 'UTC');
  assert.equal(await prisma.user.count(), 0, 'Use a fresh audit database');
  assert.equal(await prisma.event.count(), 0, 'Use a fresh audit database');
  const org = await prisma.organization.create({ data: { name: 'Baseline', plan_tier: 'BUSINESS' } });
  const user = await prisma.user.create({
    data: { email: 'baseline@example.invalid', password_hash: 'unused' },
  });
  await prisma.organizationMembership.create({
    data: { organization_id: org.id, user_id: user.id, role: 'OWNER' },
  });
  const session = await prisma.userSession.create({
    data: { user_id: user.id, expires_at: new Date(Date.now() + 3_600_000) },
  });
  const projects = [];
  for (let index = 0; index < 4; index++) {
    projects.push(await prisma.project.create({
      data: { organization_id: org.id, name: `Baseline ${index}`, slug: `baseline-${index}` },
    }));
  }
  const now = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  for (const [index, project] of projects.entries()) {
    await prisma.$executeRaw`INSERT INTO "Session" (id,project_id,session_id,app,platform,environment,release,user_id,started_at,ended_at)
      SELECT gen_random_uuid(), ${project.id}, 's-'||g, 'app-'||(g%3), 'web', CASE WHEN g%10=0 THEN 'staging' ELSE 'production' END, '1.0.'||(g%8), 'u-'||(g%1600),
      ${now}::timestamp - ((g*13)%43200)*interval '1 minute', ${now}::timestamp - ((g*13)%43200)*interval '1 minute' + interval '30 seconds'
      FROM generate_series(1,${index === 0 ? 3500 : 300}) g`;
    await prisma.$executeRaw`INSERT INTO "Event" (id,project_id,app,platform,environment,release,name,user_id,session_id,properties,created_at)
      SELECT gen_random_uuid(), ${project.id}, s.app, 'web', s.environment, s.release,
      CASE WHEN n<=3 THEN 'page_view' WHEN n<=6 THEN '$request' WHEN n=7 THEN '$web_vital' ELSE 'action_'||((n+length(s.session_id))%12) END,
      s.user_id,s.session_id,jsonb_build_object('path','/route/'||(n%5),'duration_ms',40+n*19,'source','synthetic'),s.started_at+n*interval '1 second'
      FROM "Session" s CROSS JOIN generate_series(1,10) n WHERE s.project_id=${project.id}`;
    if (index === 0) {
      await prisma.$executeRaw`INSERT INTO "ErrorGroup" (id,project_id,fingerprint,message,app,environment,release,platform,occurrences,first_seen,last_seen)
      SELECT gen_random_uuid(), ${project.id}, 'fp-'||g, 'synthetic error '||g, 'app-'||(g%3), 'production','1.0.0','web',20,
        ${now}::timestamp-interval '12 days', ${now}::timestamp-interval '5 minutes' FROM generate_series(1,50) g`;
      await prisma.$executeRaw`INSERT INTO "ErrorOccurrence" (id,error_group_id,release,platform,environment,created_at)
      SELECT gen_random_uuid(),e.id,'1.0.0','web','production', ${now}::timestamp-g*interval '6 hours' FROM "ErrorGroup" e CROSS JOIN generate_series(1,20) g WHERE e.project_id=${project.id}`;
    }
  }
  await prisma.$executeRaw`ANALYZE`;
  const main = projects[0];
  const issued = await createProjectApiKey(prisma,main.id, { name: 'Baseline' });
  if (!issued.ok) throw new Error('API key seed failed');
  return { main, session, ingestKey: issued.key.fullKey };
}

async function sample(url, round, { name, path, headers, body, status, count }) {
  const concurrency = 4;
  const warmup = 10;
  console.error(`Round ${round}: ${name} (warm-up then ${count} requests)`);

  async function request(index, stage) {
    const start = performance.now();
    try {
      const response = await fetch(url + path, {
        method: body ? 'POST' : 'GET',
        headers,
        body,
        signal: AbortSignal.timeout(15_000),
      });
      await response.arrayBuffer();
      assert.equal(response.status, status);
    } catch (cause) {
      throw new Error(`Round ${round} ${name}: ${stage} request ${index + 1} failed`, { cause });
    }
    return performance.now() - start;
  }

  for (let index = 0; index < warmup; index++) {
    await request(index, 'warm-up');
  }

  const elapsed = [];
  let next = 0;
  const start = performance.now();
  const workers = await Promise.allSettled(Array.from({ length: concurrency }, async () => {
    while (next < count) {
      elapsed.push(await request(next++, 'measured'));
    }
  }));
  for (const worker of workers) {
    if (worker.status === 'rejected') throw worker.reason;
  }
  assert.equal(elapsed.length, count);
  const rps = count * 1000 / (performance.now() - start);
  elapsed.sort((a, b) => a - b);
  const [p50, p95, p99] = [0.50, 0.95, 0.99].map(q => Number(elapsed[Math.ceil(q * count) - 1].toFixed(2)));
  console.log(JSON.stringify({ round, name, count, concurrency, rps: Number(rps.toFixed(1)), p50, p95, p99 }));
}

let app;
try {
  console.error('Seeding the audit database');
  const { main, session, ingestKey } = await seed();
  app = await createApp();
  const url = await app.listen({ host: '127.0.0.1', port: 0 });
  const read = { authorization: `Bearer ${session.id}`, 'x-project-id': main.id };
  const write = { authorization: `Bearer ${ingestKey}`, 'content-type': 'application/json' };
  const event = {
    app: 'app-1',
    platform: 'web',
    environment: 'production',
    release: '1.0.1',
    name: 'phase1_write',
    user_id: 'u-1',
    session_id: 's-1',
    properties: { path: '/route/1', source: 'synthetic' },
  };
  const singleCount = 200;
  const batchCount = 200;
  const batchSize = 10;
  const rounds = 3;
  const scenarios = [
    { name: 'health-db', path: '/health', status: 200, count: 200 },
    { name: 'events', path: '/api/events?range=7d', headers: read, status: 200, count: 200 },
    { name: 'overview', path: '/api/overview?range=7d', headers: read, status: 200, count: 100 },
    { name: 'single', path: '/ingest/event', headers: write, body: JSON.stringify(event), status: 204, count: singleCount },
    {
      name: 'batch10',
      path: '/ingest/batch',
      headers: write,
      body: JSON.stringify({ events: Array.from({ length: batchSize }, () => event) }),
      status: 204,
      count: batchCount,
    },
  ];

  for (let round = 1; round <= rounds; round++) {
    for (const scenario of scenarios) {
      await sample(url, round, scenario);
    }
  }

  const acceptedRows = await prisma.event.count({ where: { project_id: main.id, name: event.name } });
  const meter = await prisma.usageMonthly.aggregate({
    where: { project_id: main.id },
    _sum: { ingest_units: true },
  });
  const expectedRows = rounds * (singleCount + 10 + (batchCount + 10) * batchSize);
  assert.equal(acceptedRows, expectedRows);
  assert.equal(meter._sum.ingest_units, expectedRows);
  console.log(JSON.stringify({ rounds, acceptedRows, ingestUnits: meter._sum.ingest_units }));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  try {
    await app?.close();
  } finally {
    await prisma.$disconnect();
  }
}
