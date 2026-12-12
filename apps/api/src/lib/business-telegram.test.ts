import { sealTelegramUrl } from "./telegram-webhook-secret.js";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { businessDigestSlot, businessSettings, enqueueBusinessDigest, enqueueBusinessSignal, eventBusinessSignal, internalBusinessEmail, notifyNativeBusiness } from "./business-telegram.js";
import { enqueueAlertWebhookDeliveries } from "./alert-webhook-dispatch.js";
import { processNextAlertWebhookDelivery } from "./alert-webhook-worker.js";
import { formatProductRollup, readBesedolovRollup } from "./business-product-rollups.js";
import { prisma } from "./db.js";

const projectId = randomUUID();
const webhookId = randomUUID();
const tackoKeyId = randomUUID();
const config = {
  projectId, webhookId, tackoKeyId, digest: true,
  internalDomains: ["tacko.test"], internalEmails: ["owner@example.test"],

};
const settings = businessSettings({ BUSINESS_TELEGRAM: JSON.stringify(config) })!;
const event = { app: "Tacko", environment: "production", platform: "chrome-extension", name: "extension_installed",
  anonymous_id: "a".repeat(32), properties: { reason: "install", name: "private@example.test" } };

describe("internal business Telegram", () => {
  it("fails closed when no configuration or on arbitrary product labels", () => {
    expect(businessSettings({})).toBeNull();
    expect(businessSettings({ BUSINESS_TELEGRAM: "{" })).toBeNull();
    expect(eventBusinessSignal(settings, projectId, tackoKeyId, { ...event, name: "checkout_started", platform: "web",
      notification_key: "a".repeat(64), properties: { product: "private@example.test" } })).toBeNull();
  });
  it("distinguishes fresh install and first use from updates, QA and other projects", () => {
    expect(eventBusinessSignal(settings, projectId, tackoKeyId, event)).toEqual({ app: "AI Chat Handoff", kind: "extension_installed", key: event.anonymous_id });
    expect(eventBusinessSignal(settings, projectId, tackoKeyId, { ...event, name: "first_successful_use" })?.kind).toBe("first_successful_use");
    expect(eventBusinessSignal(settings, projectId, tackoKeyId, { ...event, properties: { reason: "update" } })).toBeNull();
    expect(eventBusinessSignal(settings, projectId, tackoKeyId, { ...event, properties: { reason: "install", internal: true } })).toBeNull();
    expect(eventBusinessSignal(settings, projectId, tackoKeyId, { ...event, environment: "preview" })).toBeNull();
    expect(eventBusinessSignal(settings, randomUUID(), tackoKeyId, event)).toBeNull();
    expect(eventBusinessSignal(settings, projectId, randomUUID(), event)).toBeNull();
    expect(internalBusinessEmail(settings, "TEST@tacko.test")).toBe(true);
    expect(internalBusinessEmail(settings, "Owner@example.test")).toBe(true);
  });
  it("requires a trusted server token for sales and distinguishes checkout from payment", () => {
    const sale = { ...event, platform: "web", properties: { product: "serieskeeper" }, notification_key: "b".repeat(64) };
    expect(eventBusinessSignal(settings, projectId, tackoKeyId, { ...sale, name: "checkout_started" })?.kind).toBe("checkout_started");
    expect(eventBusinessSignal(settings, projectId, tackoKeyId, { ...sale, name: "serieskeeper_preorder_paid" })?.kind).toBe("payment_succeeded");
    expect(eventBusinessSignal(settings, projectId, undefined, { ...sale, name: "checkout_started" })).toBeNull();
    expect(eventBusinessSignal(settings, projectId, tackoKeyId, { ...sale, name: "checkout_started", notification_key: undefined })).toBeNull();
  });
  it("formats only aggregate counts, distinguishes true zero from missing data", () => {
    expect(formatProductRollup("Unjica", { signups: 0, active: 3, editions: 0 })).toContain("0 novih prijav");
    expect(formatProductRollup("Unjica", { signups: 0, active: 3, editions: 0, email: "private@example.test" })).toContain("ni preverjenih");
    expect(formatProductRollup("Besedolov", { players: 2, words: 4, registrations: 0 })).toContain("2 aktivnih");
    expect(formatProductRollup("Besedolov", undefined)).toContain("ni preverjenih");
  });
  it("does not follow redirects or accept stale and extra Besedolov data", async () => {
    const day = "2026-12-10";
    const json = (body: object) => vi.fn(async () => Response.json(body));
    const valid = json({ day, players: 2, words: 4, registrations: 0 });
    expect(await readBesedolovRollup("a".repeat(64), day, valid)).toEqual({ players: 2, words: 4, registrations: 0 });
    expect(valid).toHaveBeenCalledWith("https://besedolov-api.tacko.io/api/game/business-digest", expect.objectContaining({ redirect: "error" }));
    expect(await readBesedolovRollup("a".repeat(64), day, json({ day: "2026-12-09", players: 2, words: 4, registrations: 0 }))).toBeNull();
    expect(await readBesedolovRollup("a".repeat(64), day, json({ day, players: 2, words: 4, registrations: 0, email: "private@example.test" }))).toBeNull();
  });
  it("uses 21:00 Ljubljana in winter and summer", () => {
    expect(businessDigestSlot(new Date("2026-12-10T19:59:59Z"))).toBeNull();
    expect(businessDigestSlot(new Date("2026-12-10T20:00:00Z"))).toBe("2026-12-10");
    expect(businessDigestSlot(new Date("2026-07-10T18:59:59Z"))).toBeNull();
    expect(businessDigestSlot(new Date("2026-07-10T19:00:00Z"))).toBe("2026-07-10");
    expect(businessDigestSlot(new Date("2026-07-10T22:00:00Z"))).toBeNull();
  });
});

describe("hosted billing alerts", () => {
  it("uses only the selected project's rules for live checkout and paid events", async () => {
    const orgId = randomUUID();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BUSINESS_TELEGRAM", "");
    vi.stubEnv("NATIVE_BILLING_ALERT_PROJECT_ID", projectId);
    const alertRule = { findMany: vi.fn(async () => [
      { name: "TT checkout", destination_ids: [webhookId],
        conditions: [{ type: "EVENT_RECEIVED", app: "Telemetry Tracker", eventName: "checkout_started", environment: "production", requiresReceipt: true }] },
      { name: "TT payment", destination_ids: [webhookId],
        conditions: [{ type: "EVENT_RECEIVED", app: "Telemetry Tracker", eventName: "payment_succeeded", environment: "production", requiresReceipt: true }] },
    ]) };
    const seen = new Map<string, { title: string; body: string }>();
    const enqueue = vi.fn(async () => ({ count: 1 }));
    const tx = {
      alertEvent: { createManyAndReturn: vi.fn(async ({ data }: { data: { id: string; title: string; body: string; dedupe_key: string }[] }) =>
        data.flatMap((alert) => {
          if (seen.has(alert.dedupe_key)) return [];
          seen.set(alert.dedupe_key, alert);
          return [{ id: alert.id }];
        })) },
      projectWebhook: { findMany: vi.fn(async () => [{ id: webhookId }]) },
      alertWebhookDelivery: { createMany: enqueue },
    };
    const db = { project: { findFirst: vi.fn(async () => ({ id: projectId })) }, alertRule,
      $transaction: async (run: (t: typeof tx) => unknown) => run(tx) };
    try {
      await notifyNativeBusiness(db as never, "checkout_started", "test-checkout", { enabled: false, orgId });
      await notifyNativeBusiness(db as never, "payment_succeeded", "missing-live-flag", { orgId });
      await notifyNativeBusiness(db as never, "subscription_started", "not-requested", { enabled: true, orgId });
      expect(db.project.findFirst).not.toHaveBeenCalled();
      await notifyNativeBusiness(db as never, "checkout_started", "private-checkout", { enabled: true, orgId });
      await notifyNativeBusiness(db as never, "payment_succeeded", "private-invoice", { enabled: true, orgId });
      await notifyNativeBusiness(db as never, "payment_succeeded", "private-invoice", { enabled: true, orgId });
      expect(seen.size).toBe(2);
      expect(enqueue).toHaveBeenCalledTimes(2);
      expect(alertRule.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ project_id: projectId }) }));
      const rendered = [...seen.values()].map(({ title, body }) => title + ": " + body).join("\n");
      expect(rendered).toContain("TT checkout: Event received: checkout_started (application: Telemetry Tracker).");
      expect(rendered).toContain("TT payment: Event received: payment_succeeded (application: Telemetry Tracker).");
      expect(rendered).not.toMatch(/private-checkout|private-invoice/);
    } finally { vi.unstubAllEnvs(); }
  });
});

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("business outbox on Postgres", () => {
  it("dedupes concurrent receipts, excludes the destination from regular alerts and queues one aggregate digest", async () => {
    const org = await prisma.organization.create({ data: { name: "Business Telegram fixture" } });
    vi.stubEnv("BUSINESS_TELEGRAM", JSON.stringify(config));
    vi.stubEnv("BUSINESS_TELEGRAM_DEDUPE_SECRET", "5".repeat(64));
    vi.stubEnv("TELEGRAM_WEBHOOK_ENCRYPTION_KEY", "8".repeat(64));
    try {
      await prisma.project.create({ data: { id: projectId, organization_id: org.id, name: "Tacko fixture", slug: "tacko-fixture" } });
      await prisma.projectWebhook.create({ data: { id: webhookId, project_id: projectId,
        provider: "TELEGRAM", url: sealTelegramUrl("https://api.telegram.org/bot123:test/sendMessage"), config: { chatId: "123" } } });
      const s = eventBusinessSignal(settings, projectId, tackoKeyId, event)!;
      const run = () => prisma.$transaction(tx => enqueueBusinessSignal(tx, settings, s));
      expect((await Promise.all([run(), run(), run()])).filter(Boolean)).toHaveLength(1);
      const payment = { app: "SeriesKeeper", kind: "payment_succeeded" as const, key: "payment-fixture", money: { minor: 1900, currency: "USD" as const } };
      expect(await prisma.$transaction(tx => enqueueBusinessSignal(tx, settings, payment))).toBe(true);
      expect(await prisma.$transaction(tx => enqueueBusinessSignal(tx, settings, payment))).toBe(false);
      expect(await prisma.alertWebhookDelivery.count({ where: { webhook_id: webhookId } })).toBe(0);
      expect(await enqueueAlertWebhookDeliveries(prisma, { projectId, dedupeKey: "dev:test", alertEventId: randomUUID() })).toBe(0);
      const now = new Date("2099-12-10T20:01:00Z");
      const sample = new Date("2099-12-10T19:59:00Z");
      await prisma.alertEvent.updateMany({ where: { project_id: projectId }, data: { fired_at: sample } });
      await prisma.event.createMany({ data: [
        { project_id: projectId, app: "Tacko", name: "page_view", platform: "web", environment: "production", created_at: sample },
        { project_id: projectId, app: "Tacko", name: "page_view", platform: "web", environment: "production", created_at: sample, properties: { internal: true } },
      ] });
      const first = await enqueueBusinessDigest(prisma, now);
      expect(first).toBe(true);
      expect(await enqueueBusinessDigest(prisma, now)).toBe(false);
      const report = await prisma.alertEvent.findFirstOrThrow({ where: { project_id: projectId, dedupe_key: { startsWith: "business:digest:" } } });
      expect(report.body).toContain("Tacko: 1 zabeleženih ogledov");
      expect(report.body).toContain("AI Chat Handoff: nova namestitev razširitve 1");
      expect(report.body).toContain("Zabeležena bruto plačila");
      expect(report.body).toMatch(/SeriesKeeper: 19,00/);
      expect(report.body).not.toContain("private@example.test");
      expect(report.body).not.toContain(event.anonymous_id);

      const send = vi.fn(async (_value: { body: string }) => ({ ok: false as const, httpStatus: null, error: "timeout" }));
      const worker = { prisma, now: () => now, sendImpl: send };
      const a = await processNextAlertWebhookDelivery(worker);
      const b = await processNextAlertWebhookDelivery(worker);
      expect([a.status, b.status]).toEqual(["failed", "idle"]);
      expect([a, b].map(r => r.status === "failed" && r.terminal)).toEqual(["DEAD", false]);
      expect(send).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(send.mock.calls.map(x => x[0].body))).not.toMatch(/private@example.test|aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/);
      expect((await processNextAlertWebhookDelivery(worker)).status).toBe("idle");
    } finally {
      vi.unstubAllEnvs();
      await prisma.organization.delete({ where: { id: org.id } });
    }
  });
});
