import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createAlertRule, evaluateAlertRulesForProject } from "./alert-rules.js";
import { enqueueInstantEventAlerts, instantTriggerKey, listInstantEventBindings } from "./event-alerts.js";
import { prisma } from "./db.js";

describe("event notification bindings", () => {
  it("only evaluates exact app, event and environment, never internal traffic", async () => {
    const trigger = { app: "My App", name: "work_complete", environment: "production" };
    const handler = { alertRule: { findMany: vi.fn(async () => [
      { id: "local", name: "Work completed", destination_ids: ["project-email"],
        conditions: [{ type: "EVENT_RECEIVED", app: "My App", eventName: "work_complete", environment: "production" }] },
    ]) } };
    expect((await listInstantEventBindings(handler as never, "project", [
      trigger, { ...trigger, app: "Other" }, { ...trigger, name: "work_started" },
      { ...trigger, environment: "preview" }, { ...trigger, properties: { internal: true } },
    ])).size).toBe(1);
    expect(await listInstantEventBindings(handler as never, "project", [{ ...trigger, properties: { internal: "true" } }])).toEqual(new Map());
    expect(handler.alertRule.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ project_id: "project" }) }));
  });
});

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("event notifications on PostgreSQL", () => {
  it("scopes channels to tenants, collapses overlapping rules and dedupes concurrent receipts without user data", async () => {
    const org = await prisma.organization.create({ data: { name: "Event alerts sample" } });
    try {
      const projectId = randomUUID();
      const neighbor = randomUUID();
      for (const id of [projectId, neighbor]) await prisma.project.create({ data: { id, organization_id: org.id, name: id, slug: id } });
      const wh = await prisma.projectWebhook.create({ data: { project_id: projectId, provider: "TELEGRAM",
        url: "https://api.telegram.org/bot123:test/sendMessage", config: { chatId: "123" } } });
      const other = await prisma.projectWebhook.create({ data: { project_id: neighbor, provider: "GENERIC", url: "https://example.test/alert" } });
      const event = { app: "Arbitrary connected app", name: "operation.succeeded", environment: "production",
        properties: { email: "private@example.test", message: "content secret" } };
      const rule = { name: "New outcome", destinationIds: [wh.id],
        conditions: [{ type: "EVENT_RECEIVED", app: event.app, eventName: event.name, environment: event.environment }] };
      expect((await createAlertRule(prisma, projectId, { ...rule, destinationIds: [other.id] })).ok).toBe(false);
      expect((await createAlertRule(prisma, projectId, rule)).ok).toBe(true);
      expect((await createAlertRule(prisma, projectId, { ...rule, name: "Same channel" })).ok).toBe(true);
      expect((await evaluateAlertRulesForProject(prisma, projectId, "scheduled")).fired).toBe(0);
      expect((await listInstantEventBindings(prisma, neighbor, [event])).size).toBe(0);
      const bindings = (await listInstantEventBindings(prisma, projectId, [event])).get(instantTriggerKey(event))!;
      expect(bindings).toHaveLength(1);
      const send = () => prisma.$transaction(tx => enqueueInstantEventAlerts(tx, projectId, randomUUID(), event, "b".repeat(64), bindings));
      await Promise.all([send(), send(), send()]);
      const alerts = await prisma.alertEvent.findMany({ where: { project_id: projectId } });
      expect(alerts).toHaveLength(1);
      expect(alerts[0]!.body).not.toMatch(/private@example.test|content secret|Arbitrary connected app|operation.succeeded/);
      expect(await prisma.alertWebhookDelivery.count({ where: { project_id: projectId, webhook_id: wh.id } })).toBe(1);
    } finally { await prisma.organization.delete({ where: { id: org.id } }); }
  });
});
