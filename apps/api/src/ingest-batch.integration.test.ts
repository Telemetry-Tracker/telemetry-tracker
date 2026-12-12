import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { createAlertRule } from "./lib/alert-rules.js";
import { createProjectApiKey } from "./lib/create-project-api-key.js";
import { prisma } from "./lib/db.js";
import { findAppsAlreadyRegisteredInProject } from "./lib/project-apps.js";
import { currentYearMonth } from "./lib/usage-meter.js";

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("event batch atomic writes", () => {
  const event = { app: "fixture-web", name: "test.checkout", environment: "production" };

  it("preserves scope, PII scrubbing, raw occurrences and notification receipts", async () => {
    const orgs = await Promise.all(["Primary", "Neighbor"].map((name) =>
      prisma.organization.create({ data: { name } })
    ));
    const app = await createApp();
    try {
      const [project, neighbor] = await Promise.all(orgs.map((org) => prisma.project.create({
        data: {
          name: org.name,
          slug: "batch-fixture",
          organization_id: org.id,
          pii_scrub_settings: { denyKeys: ["secret_fixture", "internal"] },
        },
      })));
      const [webhook, foreignWebhook] = await Promise.all([project, neighbor].map(({ id }) =>
        prisma.projectWebhook.create({ data: { project_id: id, url: "https://example.invalid/fixture" } })
      ));
      const rule = await createAlertRule(prisma, project.id, {
        name: "Fixture checkout",
        destinationIds: [webhook.id],
        conditions: [{ type: "EVENT_RECEIVED", app: event.app, eventName: event.name, environment: event.environment }],
      });
      expect(rule.ok).toBe(true);
      const key = await createProjectApiKey(prisma, project.id, { name: "Batch fixture", allowedApp: event.app });
      expect(key.ok).toBe(true);
      if (!key.ok) return;
      const send = (events: unknown[]) => app.inject({
        method: "POST", url: "/ingest/batch", headers: { authorization: `Bearer ${key.key.fullKey}` },
        payload: { events, project_id: neighbor.id },
      });
      const sharedReceipt = "a".repeat(64);
      const publicEvent = { ...event, notification_key: sharedReceipt, properties: { secret_fixture: "secret_marker" } };
      expect((await send([publicEvent, { ...event, app: "outside-key-scope" }])).statusCode).toBe(403);
      expect((await send([publicEvent, { ...event, name: "" }])).statusCode).toBe(400);
      expect((await send([])).statusCode).toBe(204);
      expect(await prisma.usageMonthly.count({ where: { project_id: project.id } })).toBe(0);
      expect(await prisma.event.count({ where: { project_id: project.id } })).toBe(0);

      expect((await send([
        publicEvent, publicEvent,
        { ...event, properties: { internal: true, secret_fixture: "secret_marker" } },
      ])).statusCode).toBe(204);
      expect((await send([publicEvent])).statusCode).toBe(204);

      const rows = await prisma.event.findMany({ where: { project_id: project.id } });
      expect(rows).toHaveLength(4);
      expect(JSON.stringify(rows)).not.toContain("secret_marker");
      expect(await prisma.usageMonthly.findFirst({ where: { project_id: project.id } }))
        .toMatchObject({ ingest_units: 4 });
      expect(await prisma.alertEvent.count({ where: { project_id: project.id } })).toBe(1);
      expect(await prisma.alertWebhookDelivery.count({ where: { webhook_id: webhook.id } })).toBe(1);
      expect(await prisma.alertWebhookDelivery.count({ where: { webhook_id: foreignWebhook.id } })).toBe(0);
      expect(await prisma.event.count({ where: { project_id: neighbor.id } })).toBe(0);
      await prisma.event.createMany({ data: [
        { project_id: project.id, app: " legacy ", name: "historical" },
        { project_id: neighbor.id, app: "foreign", name: "historical" },
      ] });
      expect(await findAppsAlreadyRegisteredInProject(prisma, project.id, [event.app, "legacy", "foreign"]))
        .toEqual(new Set([event.app, "legacy"]));

    } finally {
      await app.close();
      await prisma.organization.deleteMany({ where: { id: { in: orgs.map(({ id }) => id) } } });
    }
  });

  it("rolls back events and outbox when another batch takes the last quota units", async () => {
    const org = await prisma.organization.create({ data: { name: "Batch quota contention" } });
    const app = await createApp();
    try {
      const project = await prisma.project.create({
        data: { name: org.name, slug: "batch-quota", organization_id: org.id, first_event_at: new Date() },
      });
      const key = await createProjectApiKey(prisma, project.id, { name: "Batch quota" });
      expect(key.ok).toBe(true);
      if (!key.ok) return;
      const webhook = await prisma.projectWebhook.create({
        data: { project_id: project.id, url: "https://example.invalid/quota" },
      });
      const rule = await createAlertRule(prisma, project.id, {
        name: "Fixture checkout", destinationIds: [webhook.id],
        conditions: [{ type: "EVENT_RECEIVED", app: event.app, eventName: event.name, environment: event.environment }],
      });
      expect(rule.ok).toBe(true);
      // Isolate contention on the monthly quota from first app-label admission.
      await prisma.projectApp.create({ data: { project_id: project.id, name: event.app } });
      const yearMonth = currentYearMonth();
      await prisma.usageMonthly.create({ data: { project_id: project.id, year_month: yearMonth, ingest_units: 249_998 } });
      const send = (id: string) => app.inject({
        method: "POST", url: "/ingest/batch", headers: { authorization: `Bearer ${key.key.fullKey}` },
        payload: { events: [0, 1].map((index) => ({ ...event, properties: { fixture: id, index } })) },
      }).then((response) => response);

      const responses: ReturnType<typeof send>[] = [];
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "UsageMonthly" WHERE project_id = ${project.id} FOR UPDATE`;
        responses.push(send(randomUUID()), send(randomUUID()));
        // Ensure both validated against the same available units before releasing the counter.
        await vi.waitFor(async () => {
          const [locks] = await prisma.$queryRaw<[{ n: number }]>`
            SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query LIKE '%INSERT INTO "UsageMonthly"%'
          `;
          expect(locks.n).toBeGreaterThanOrEqual(2);
        }, { timeout: 2_000, interval: 20 });
      });
      const results = await Promise.all(responses);
      expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([204, 429]);
      expect(results.find(({ statusCode }) => statusCode === 429)?.json())
        .toMatchObject({ code: "monthly_ingest_quota", limit: 250_000, used: 250_000 });
      const rows = await prisma.event.findMany({ where: { project_id: project.id } });
      expect(rows).toHaveLength(2);
      expect(new Set(rows.map(({ properties }) => (properties as { fixture: string }).fixture)).size).toBe(1);
      expect(await prisma.usageMonthly.findFirst({ where: { project_id: project.id } }))
        .toMatchObject({ ingest_units: 250_000 });
      expect(await prisma.alertEvent.count({ where: { project_id: project.id, rule: "ALERT_RULE" } })).toBe(2);
      expect(await prisma.alertWebhookDelivery.count({
        where: { webhook_id: webhook.id, dedupe_key: { startsWith: "immediate:event:" } },
      })).toBe(2);
    } finally {
      await app.close();
      await prisma.organization.delete({ where: { id: org.id } });
    }
  }, 10_000);
});
