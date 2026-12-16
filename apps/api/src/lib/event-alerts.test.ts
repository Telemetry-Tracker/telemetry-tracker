import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createAlertRule, evaluateAlertRulesForProject } from "./alert-rules.js";
import { besedolovOwnerReportText, checkoutProductLabel, enqueueInstantEventAlerts, instantTriggerKey, listInstantEventBindings } from "./event-alerts.js";
import { prisma } from "./db.js";
import { buildTelegramSendMessageBody } from "./alert-webhook-channel-payload.js";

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

describe("receipt-required notifications", () => {
  const trigger = { app: "Tacko", name: "purchase_confirmed", environment: "production", platform: "web" };
  const id = randomUUID();
  const rule = { name: "Confirmed payment", destination_ids: [id],
    conditions: [{ type: "EVENT_RECEIVED", app: trigger.app, eventName: trigger.name, environment: "production", requiresReceipt: true }] };

  it("only enqueues the gated rule when confirmation is present", async () => {
    const source = { alertRule: { findMany: vi.fn(async () => [rule]) } };
    const list = await listInstantEventBindings(source as never, "project", [trigger]);
    const bindings = list.get(instantTriggerKey(trigger))!;
    expect(bindings).toEqual([{ id, label: rule.name, requiresReceipt: true }]);
    // No transaction methods should be touched when trusted metadata is absent.
    expect(await enqueueInstantEventAlerts({} as never, "project", randomUUID(), trigger, undefined, bindings)).toEqual([]);
    const store = vi.fn(async (_args: { data: { body: string; dedupe_key: string }[] }) => []);
    const tx = { alertEvent: { createManyAndReturn: store } };
    const receipt = "a".repeat(64);
    await enqueueInstantEventAlerts(tx as never, "project", randomUUID(), trigger, receipt, bindings);
    await enqueueInstantEventAlerts(tx as never, "project", randomUUID(), trigger, receipt, bindings);
    expect(store).toHaveBeenCalledTimes(2);
    const [first, second] = store.mock.calls.map(([args]) => args.data[0]);
    expect(first?.dedupe_key).toBe(second?.dedupe_key);
    expect(first?.body).not.toContain(receipt);
  });

  it("preserves unrestricted rules and coalesces overlapping destinations", async () => {
    const open = { ...rule, name: "Existing rule",
      conditions: [{ type: "EVENT_RECEIVED", app: trigger.app, eventName: trigger.name, environment: "production" }] };
    const source = { alertRule: { findMany: vi.fn(async () => [rule, open]) } };
    const list = await listInstantEventBindings(source as never, "project", [trigger]);
    expect(list.get(instantTriggerKey(trigger))).toEqual([{ id, label: open.name }]);
  });
});

describe("checkout alert detail", () => {
  const trigger = { app: "Tacko", name: "checkout_started", environment: "production", platform: "web",
    properties: { product: "handoff", source: "https://private.example.test" } };
  const receipt = "b".repeat(64);
  it("includes only known products from production web checkouts with a valid receipt", () => {
    expect(checkoutProductLabel(trigger, receipt)).toBe("AI Chat Handoff");
    expect(checkoutProductLabel({ ...trigger, properties: { product: "private@example.test" } }, receipt)).toBeUndefined();
    expect(checkoutProductLabel({ ...trigger, name: "purchase_confirmed" }, receipt)).toBeUndefined();
    expect(checkoutProductLabel({ ...trigger, environment: "preview" }, receipt)).toBeUndefined();
    expect(checkoutProductLabel({ ...trigger, platform: "chrome-extension" }, receipt)).toBeUndefined();
    expect(checkoutProductLabel(trigger, undefined)).toBeUndefined();
  });

  it("adds the catalog product only to matched active Telegram destinations without changing deduplication", async () => {
    const webhookId = randomUUID();
    const genericId = randomUUID();
    const seen = new Map<string, { body: string; dedupe_key: string }>();
    const tx = {
      alertEvent: { createManyAndReturn: vi.fn(async ({ data }: { data: { id: string; body: string; dedupe_key: string }[] }) =>
        data.flatMap((alert) => {
          if (seen.has(alert.dedupe_key)) return [];
          seen.set(alert.dedupe_key, alert);
          return [{ id: alert.id }];
        })) },
      projectWebhook: { findMany: vi.fn(async ({ where }: { where: { provider?: string } }) =>
        where.provider === "TELEGRAM" ? [{ id: webhookId }] : [{ id: webhookId }, { id: genericId }]) },
      alertWebhookDelivery: { createMany: vi.fn() },
    };
    const bindings = [{ id: webhookId, label: "Tacko · Checkout started" },
      { id: genericId, label: "Checkout" }, { id: "project-email", label: "Checkout" }];
    const emit = () => enqueueInstantEventAlerts(tx as never, "project", randomUUID(), trigger, receipt, bindings);
    const emails = await emit();
    expect(emails).toHaveLength(1);
    expect(emails[0]?.body).not.toContain("Product:");
    expect(await emit()).toEqual([]);
    expect(tx.projectWebhook.findMany).toHaveBeenCalledWith({
      where: { project_id: "project", id: { in: [webhookId, genericId] }, provider: "TELEGRAM", enabled: true, deleted_at: null },
      select: { id: true },
    });
    const bodies = [...seen.values()].map(({ body }) => body);
    expect(bodies).toEqual(expect.arrayContaining([
      "Event received: checkout_started (application: Tacko).\nProduct: AI Chat Handoff",
      "Event received: checkout_started (application: Tacko).",
      "Event received: checkout_started (application: Tacko).",
    ]));
    expect(bodies).toHaveLength(3);
    expect(bodies.filter(body => body.includes("Product:"))).toHaveLength(1);
    expect(bodies.join("\n")).not.toMatch(/private|source/i);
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
      const secondWebhook = await prisma.projectWebhook.create({ data: {
        project_id: projectId, provider: "GENERIC", url: "https://example.test/second-alert",
      } });
      const secondEvent = { ...event, app: "Another app", name: "file.saved" };
      const rule = { name: "New outcome", destinationIds: [wh.id, secondWebhook.id],
        conditions: [{
          type: "EVENT_RECEIVED",
          pairs: [event, secondEvent, event].map(({ app, name }) => ({ app, eventName: name })),
          environment: event.environment,
        }] };
      expect((await createAlertRule(prisma, projectId, { ...rule, destinationIds: [other.id] })).ok).toBe(false);
      expect((await createAlertRule(prisma, projectId, rule)).ok).toBe(true);
      expect((await createAlertRule(prisma, projectId, {
        name: "Legacy rule",
        destinationIds: [wh.id],
        conditions: [{ type: "EVENT_RECEIVED", app: event.app, eventName: event.name, environment: event.environment }],
      })).ok).toBe(true);
      expect((await evaluateAlertRulesForProject(prisma, projectId, "scheduled")).fired).toBe(0);
      expect((await listInstantEventBindings(prisma, neighbor, [event])).size).toBe(0);
      const matches = await listInstantEventBindings(prisma, projectId, [
        event, secondEvent, { ...event, app: secondEvent.app }, { ...event, environment: null },
      ]);
      expect(matches.size).toBe(2);

      const send = (trigger: typeof event) => {
        const bindings = matches.get(instantTriggerKey(trigger))!;
        expect(bindings).toHaveLength(2);
        return prisma.$transaction(tx => enqueueInstantEventAlerts(tx, projectId, randomUUID(), trigger, "b".repeat(64), bindings));
      };
      await Promise.all([send(event), send(event), send(secondEvent)]);
      const alerts = await prisma.alertEvent.findMany({ where: { project_id: projectId } });
      expect(alerts).toHaveLength(4);
      for (const trigger of [event, secondEvent]) {
        expect(alerts.filter(alert => alert.body.includes(trigger.app) && alert.body.includes(trigger.name))).toHaveLength(2);
      }
      for (const alert of alerts) expect(alert.body).not.toMatch(/private@example.test|content secret/);
      expect(await prisma.alertWebhookDelivery.count({ where: { project_id: projectId, webhook_id: wh.id } })).toBe(2);
      expect(await prisma.alertWebhookDelivery.count({ where: { project_id: projectId, webhook_id: secondWebhook.id } })).toBe(2);
    } finally { await prisma.organization.delete({ where: { id: org.id } }); }
  });
});

describe("private Besedolov owner report", () => {
  const id = randomUUID();
  const receipt = "c".repeat(64);
  const event = { app:"Besedolov", name:"besedolov_owner_report_v1", environment:"production", platform:"server",
    properties: { version:1, kind:"weekly", from:"2026-12-14", through:"2026-12-20", active:17, d1:18.2,
      new_players:"private@example.invalid", debug:"never forward" } };
  it("only formats bounded allowlisted fields of a valid server receipt", () => {
    const message = besedolovOwnerReportText(event, receipt);
    expect(message).toContain("tedensko poročilo");
    expect(message).toContain("Aktivni igralci: 17");
    expect(message).toContain("18,2 %");
    expect(message).not.toContain("private@example.invalid");
    expect(message).not.toContain("debug");
    expect(besedolovOwnerReportText({...event,platform:"web"},receipt)).toBeNull();
    expect(besedolovOwnerReportText(event,undefined)).toBeNull();
    expect(besedolovOwnerReportText({...event,properties:{...event.properties,from:"2026-02-31"}},receipt)).toBeNull();
  });
  it("renders a safe guest/registered pair in the real Telegram payload", () => {
    const text = (kind: string, from: string, through: string, extra: Record<string, unknown> = {}) => {
      const body = besedolovOwnerReportText({ ...event,
        properties: { ...event.properties, kind, from, through, ...extra } }, receipt);
      expect(body).not.toBeNull();
      return JSON.parse(buildTelegramSendMessageBody({deliveryId:"fixture-delivery", projectId:"fixture-project", title:"Poročilo", body:body!, rule:"ALERT_RULE", href:null, dedupeKey:"fixture"}, {chatId:"fixture"})).text;
    };
    const previous = {previous_active:25, previous_active_guests:15, previous_active_registered:10};
    const measured = {active_guests:11, active_registered:6, ...previous};
    const weekly = text("weekly", "2026-12-14", "2026-12-20", measured);
    expect(weekly).toContain("Gostje / registrirani: 11 / 6");
    expect(weekly).toContain("Aktivni prejšnji teden: 25");
    expect(weekly).toContain("Prej – gostje / registrirani: 15 / 10");
    expect(text("monthly", "2026-12-01", "2026-12-31", measured)).toContain("Aktivni prejšnji mesec: 25");
    expect(text("daily", "2026-12-15", "2026-12-15", {...measured, active_guests:0, active_registered:17})).toContain("Gostje / registrirani: 0 / 17");
    expect(text("daily", "2026-12-15", "2026-12-15", measured)).toContain("Aktivni dan prej: 25");
    for (const unsafe of [{}, {active_guests:11}, {active_guests:null, active_registered:17},
      {active_guests:2, active_registered:15}, {active_guests:"11", active_registered:6},
      {active_guests:11, active_registered:9}]) {
      const rendered = text("weekly", "2026-12-14", "2026-12-20", unsafe);
      expect(rendered).toContain("Aktivni igralci: 17");
      expect(rendered).not.toContain("Gostje / registrirani");
      expect(rendered).not.toContain("Prej – gostje / registrirani");
    }
  });
  it("routes only to the explicitly configured active Telegram destination with a receipt-bound rule", async () => {
    vi.stubEnv("BESED_OWNER_REPORT_TELEGRAM_DESTINATION_ID",id);
    try {
      const deliveries=vi.fn();
      const written: string[]=[];
      const tx={
        projectWebhook: {findFirst: vi.fn(async () => ({id})), findMany: vi.fn(async () => [{id}])},
        alertEvent:{createManyAndReturn:vi.fn(async ({data}:{data:{id:string,body:string}[]}) =>
          data.map(x => {written.push(x.body);return {id:x.id};}))},
        alertWebhookDelivery:{createMany:deliveries},
      };
      const destination={id,label:"Poročilo",requiresReceipt:true};
      const emit=(bindings:Parameters<typeof enqueueInstantEventAlerts>[5]) =>
        enqueueInstantEventAlerts(tx as never,"project",randomUUID(),event,receipt,bindings);
      expect(await emit([{...destination,requiresReceipt:false},{...destination,id:randomUUID()}])).toEqual([]);
      expect(deliveries).not.toHaveBeenCalled();
      expect(await emit([destination,{...destination,id:"project-email"}])).toEqual([]);
      expect(written).toHaveLength(1);
      expect(deliveries).toHaveBeenCalledTimes(1);
      expect(tx.projectWebhook.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({id,provider:"TELEGRAM",enabled:true})
      }));
    } finally {vi.unstubAllEnvs();}
  });
});

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("owner report private routing on PostgreSQL", () => {
  it("writes exactly one delivery to the verified Telegram destination", async () => {
    const org = await prisma.organization.create({data:{name:"Owner digest isolated fixture"}});
    try {
      const projectId = randomUUID();
      await prisma.project.create({data:{id:projectId,organization_id:org.id,name:projectId,slug:projectId}});
      const [telegram, generic] = await Promise.all([
        prisma.projectWebhook.create({data:{project_id:projectId,provider:"TELEGRAM",url:"https://api.telegram.org/bot123:test/sendMessage",config:{chatId:"123"}}}),
        prisma.projectWebhook.create({data:{project_id:projectId,provider:"GENERIC",url:"https://example.test/no-delivery"}}),
      ]);
      const event = {app:"Besedolov",name:"besedolov_owner_report_v1",environment:"production",platform:"server",
        properties:{version:1,kind:"daily",from:"2026-12-15",through:"2026-12-15",active:17,words:1281}};
      const receipt = "d".repeat(64);
      vi.stubEnv("BESED_OWNER_REPORT_TELEGRAM_DESTINATION_ID", telegram.id);
      const send = async () => prisma.$transaction(tx => enqueueInstantEventAlerts(tx,projectId,randomUUID(),event,receipt,[
        {id:telegram.id,label:"Besedolov",requiresReceipt:true},
        {id:generic.id,label:"Do not send",requiresReceipt:true},
      ]));
      await Promise.all([send(), send(), send()]);
      const alerts=await prisma.alertEvent.findMany({where:{project_id:projectId}});
      expect(alerts).toHaveLength(1);
      expect(alerts[0]?.body).toContain("Aktivni igralci: 17");
      const deliveries=await prisma.alertWebhookDelivery.findMany({where:{project_id:projectId}});
      expect(deliveries.map(x=>x.webhook_id)).toEqual([telegram.id]);
    } finally {
      vi.unstubAllEnvs();
      await prisma.organization.delete({where:{id:org.id}});
    }
  });
});
