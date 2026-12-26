import type { DashboardNotificationItem } from "./dashboard-notifications.js";
import { createHash, randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { parseStoredConditions, PROJECT_EMAIL_DESTINATION_ID } from "./alert-rules.js";
import { notifyProjectMembersByEmail } from "./notification-email-dispatch.js";

import { products } from "./business-telegram-config.js";

type Trigger = { app: string; name: string; environment: string | null; platform?: string | null; properties?: unknown };
type Binding = { id: string; label: string; requiresReceipt?: boolean };
const isReceipt = (value: string | undefined) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export function eventIsInternal(properties: unknown) {
  if (typeof properties !== "object" || properties === null) return false;
  const internal = (properties as Record<string, unknown>).internal;
  return internal === true || internal === "true" || internal === 1 || internal === "1";
}

export async function listInstantEventBindings(
  prisma: PrismaClient, projectId: string, triggers: Trigger[],
): Promise<Map<string, Binding[]>> {
  const tuples = [...new Map(triggers.filter(e => !eventIsInternal(e.properties) && e.name.length <= 200)
    .map(e => [instantTriggerKey(e), e])).values()];
  if (!tuples.length) return new Map();
  const candidates = await prisma.alertRule.findMany({
    where: { project_id: projectId, source: "CUSTOM", enabled: true, deleted_at: null,
      // PostgreSQL array containment works on JSONB rule objects; bounded by the current project rule limit.
      conditions: { array_contains: [{ type: "EVENT_RECEIVED" }] } },
    orderBy: { id: "asc" },
    select: { name: true, id: true, conditions: true, destination_ids: true },
  });
  const rules = candidates.flatMap(candidate => {
    const { conditions, skippedUnknown } = parseStoredConditions(candidate.conditions);
    const condition = conditions[0];
    if (skippedUnknown || conditions.length !== 1 || condition?.type !== "EVENT_RECEIVED") return [];
    const pairs = "pairs" in condition ? condition.pairs : [condition];
    return [{
      candidate,
      environment: condition.environment,
      requiresReceipt: condition.requiresReceipt === true,
      pairKeys: new Set(pairs.map(({ app, eventName }) => JSON.stringify([app, eventName]))),
    }];
  });

  const result = new Map<string, Binding[]>();
  for (const e of tuples) {
    const bindings = new Map<string, Binding>();
    const pairKey = JSON.stringify([e.app, e.name]);
    for (const { candidate, environment, pairKeys, requiresReceipt } of rules) {
      if (!pairKeys.has(pairKey) || (environment !== null && environment !== e.environment)) continue;
      if (!Array.isArray(candidate.destination_ids)) continue;
      for (const destination of candidate.destination_ids) {
        if (typeof destination !== "string" || (destination !== PROJECT_EMAIL_DESTINATION_ID && !/^[0-9a-f-]{36}$/i.test(destination))) continue;
        const existing = bindings.get(destination);
        if (!existing || (existing.requiresReceipt && !requiresReceipt)) {
          bindings.set(destination, { id: destination, label: candidate.name, ...(requiresReceipt ? { requiresReceipt: true } : {}) });
        }
      }
    }
    if (bindings.size) result.set(instantTriggerKey(e), [...bindings.values()].sort((a,b) => a.id.localeCompare(b.id)));
  }
  return result;
}

export function instantTriggerKey(e: Trigger) {
  return JSON.stringify([e.app, e.name, e.environment]);
}

const href = "/dashboard/alerts";
export function checkoutProductLabel(trigger: Trigger, notificationKey: string | undefined) {
  if (trigger.name !== "checkout_started" || trigger.environment !== "production" || trigger.platform !== "web"
    || !isReceipt(notificationKey)
    || typeof trigger.properties !== "object" || trigger.properties === null) return undefined;
  const { product } = trigger.properties as Record<string, unknown>;
  return typeof product === "string" ? products.get(product) : undefined;
}

const BESED_OWNER_EVENT = "besedolov_owner_report_v1";

export function besedolovOwnerReportText(trigger: Trigger, receipt: string | undefined) {
  if (trigger.app !== "Besedolov" || trigger.name !== BESED_OWNER_EVENT ||
      trigger.environment !== "production" || trigger.platform !== "server" || !isReceipt(receipt) ||
      typeof trigger.properties !== "object" || trigger.properties === null) return null;
  const x = trigger.properties as Record<string, unknown>;
  function dateFrom(value: unknown) {
    if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return null;
    const day = new Date(value + "T12:00:00Z");
    return Number.isFinite(+day) && day.toISOString().slice(0, 10) === value ? day : null;
  }
  const first = dateFrom(x.from);
  const last = dateFrom(x.through);
  if (x.version !== 1 || !first || !last || +first > +last || +last - +first > 31 * 86400000) return null;
  const period = x.kind === "daily" && +first === +last ? "Dnevno"
    : x.kind === "weekly" && first.getUTCDay() === 1 && +last - +first === 6 * 86400000 ? "Tedensko"
    : x.kind === "monthly" && first.getUTCDate() === 1 && first.getUTCMonth() === last.getUTCMonth()
      && new Date(+last + 86400000).getUTCDate() === 1 ? "Mesečno" : null;
  if (!period) return null;
  const number = new Intl.NumberFormat("sl-SI", { maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat("sl-SI", { dateStyle: "long", timeZone: "Europe/Ljubljana" });
  const metrics = [
    ["active", "Aktivni igralci", false],
    ["previous_active", period === "Dnevno" ? "Aktivni dan prej" : period === "Tedensko" ? "Aktivni prejšnji teden" : "Aktivni prejšnji mesec", false],
    ["new_players", "Prvič igrali", false], ["words", "Potrjene besede", false],
    ["players_10", (period === "Dnevno" ? "Igralci" : "Igralni dnevi") + " z vsaj 10 besedami", false], ["hints", "Razkriti namigi", false],
    ["d1", "Vračanje D1", true], ["d7", "Vračanje D7", true], ["d30", "Vračanje D30", true],
    ["players_50", "Igralni dnevi z vsaj 50 besedami", false],
    ["players_100", "Igralni dnevi z vsaj 100 besedami", false],
    ["exploration", "Povprečna raziskanost", true], ["all_goals", "Prevzeti bonusi za vse cilje", false],
    ["discussion", "Prispevki v Debati", false], ["achievements", "Igralni dnevi z dosežkom", false],
    ["visits", "Izmerjeni obiski", false], ["entries", "Izmerjeni prehodi v igro", false],
  ] as const;
  // Match the publisher's paired suppression: never show one cell, or a
  // nonzero cell below five, even if a partial or malformed event arrives.
  const allowedSegment = (n: unknown): n is number => typeof n === "number" &&
    Number.isSafeInteger(n) && (n === 0 || n >= 5);
  const lines = metrics.flatMap(([key, label, percent]) => {
    const n = x[key];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 ||
        !(percent ? n <= 100 : Number.isSafeInteger(n))) return [];
    const items = [label + ": " + number.format(n) + (percent ? " %" : "")];
    if (key === "active" || key === "previous_active") {
      const prefix = key === "active" ? "" : "previous_";
      const guests = x[prefix + "active_guests"];
      const registered = x[prefix + "active_registered"];
      if (allowedSegment(guests) && allowedSegment(registered) && guests + registered === n) {
        items.push((prefix ? "Prej – gostje / registrirani: " : "Gostje / registrirani: ") +
          number.format(guests) + " / " + number.format(registered));
      }
    }
    return items;
  });
  return ["Besedolov · " + period.toLowerCase() + " poročilo",
    +first === +last ? date.format(first) : date.format(first) + " – " + date.format(last), ...lines, ...(lines.length ? [] : ["Ni dovolj podatkov."]),
    "https://admin.besedolov.site/analytics/owner-reports"].join("\n");
}

type InstantEvent = {
  eventId: string;
  trigger: Trigger;
  notificationKey?: string;
  bindings: Binding[];
};

export async function enqueueInstantEventAlerts(
  tx: Prisma.TransactionClient, projectId: string, eventId: string,
  trigger: Trigger, notificationKey: string | undefined, bindings: Binding[],
) {
  return enqueueInstantEventAlertsBatch(tx, projectId, [{ eventId, trigger, notificationKey, bindings }]);
}

export async function enqueueInstantEventAlertsBatch(
  tx: Prisma.TransactionClient, projectId: string, events: InstantEvent[],
): Promise<DashboardNotificationItem[]> {
  const candidates = new Map<string, { destination: string; product?: string; alert: Prisma.AlertEventCreateManyInput & { id: string } }>();
  const firedAt = new Date();
  const configuredOwnerTarget = process.env.BESED_OWNER_REPORT_TELEGRAM_DESTINATION_ID;
  const ownerTarget = events.some(({ trigger }) => trigger.name === BESED_OWNER_EVENT) &&
    configuredOwnerTarget && /^[0-9a-f-]{36}$/i.test(configuredOwnerTarget)
    ? await tx.projectWebhook.findFirst({ where: { id: configuredOwnerTarget, project_id: projectId,
      provider: "TELEGRAM", enabled: true, deleted_at: null }, select: { id: true } })
    : null;
  for (const { eventId, trigger, notificationKey, bindings } of events) {
    if (eventIsInternal(trigger.properties)) continue;
    const ownerDaily = trigger.name === BESED_OWNER_EVENT;
    const ownerBody = ownerDaily ? besedolovOwnerReportText(trigger, notificationKey) : null;
    if (ownerDaily && (!ownerBody || !ownerTarget)) continue;
    const body = ownerBody ?? `Event received: ${trigger.name} (application: ${trigger.app}).`;
    const product = checkoutProductLabel(trigger, notificationKey);
    for (const binding of bindings) {
      if (ownerDaily && (binding.id !== ownerTarget?.id || !binding.requiresReceipt)) continue;
      if (binding.requiresReceipt && !isReceipt(notificationKey)) continue;
      const hash = createHash("sha256").update(JSON.stringify([
        // The optional receipt deduplicates notifications, never raw analytics.
        binding.id, instantTriggerKey(trigger), notificationKey ?? eventId,
      ])).digest("hex");
      const dedupeKey = `immediate:event:${hash}`;
      if (candidates.has(dedupeKey)) continue;
      candidates.set(dedupeKey, {
        destination: binding.id,
        product,
        alert: { id: randomUUID(), project_id: projectId, rule: "ALERT_RULE",
          title: binding.label, body, href: ownerDaily ? "https://admin.besedolov.site/analytics/owner-reports" : href, dedupe_key: dedupeKey, fired_at: firedAt },
      });
    }
  }
  if (!candidates.size) return [];

  const checkoutDestinations = [...new Set([...candidates.values()].flatMap(({ destination, product }) =>
    product && destination !== PROJECT_EMAIL_DESTINATION_ID ? [destination] : []
  ))];
  if (checkoutDestinations.length) {
    const telegram = await tx.projectWebhook.findMany({
      where: { project_id: projectId, id: { in: checkoutDestinations }, provider: "TELEGRAM", enabled: true, deleted_at: null },
      select: { id: true },
    });
    const telegramIds = new Set(telegram.map(({ id }) => id));
    for (const { destination, product, alert } of candidates.values()) {
      if (product && telegramIds.has(destination)) alert.body += `
Product: ${product}`;
    }
  }

  // Use one lock order for overlapping receipts from concurrent batches.
  const created = await tx.alertEvent.createManyAndReturn({
    data: [...candidates.keys()].sort().map((key) => candidates.get(key)!.alert),
    skipDuplicates: true,
    select: { id: true },
  });
  const createdIds = new Set(created.map(({ id }) => id));
  const emails: DashboardNotificationItem[] = [];
  const deliveries: Prisma.AlertWebhookDeliveryCreateManyInput[] = [];
  for (const { destination, alert } of candidates.values()) {
    if (!createdIds.has(alert.id)) continue;
    if (destination === PROJECT_EMAIL_DESTINATION_ID) {
      emails.push({ id: alert.dedupe_key, type: "alert", title: alert.title,
        body: alert.body, href, occurredAt: firedAt.toISOString() });
    } else {
      deliveries.push({ webhook_id: destination, project_id: projectId, alert_event_id: alert.id,
        dedupe_key: alert.dedupe_key, next_attempt_at: firedAt });
    }
  }
  if (deliveries.length) {
    const webhooks = await tx.projectWebhook.findMany({
      where: { project_id: projectId, enabled: true, deleted_at: null,
        id: { in: [...new Set(deliveries.map(({ webhook_id }) => webhook_id))] } },
      select: { id: true },
    });
    const allowed = new Set(webhooks.map(({ id }) => id));
    const enabledDeliveries = deliveries.filter(({ webhook_id }) => allowed.has(webhook_id));
    if (enabledDeliveries.length) await tx.alertWebhookDelivery.createMany({ data: enabledDeliveries });
  }
  return emails;
}

export async function deliverInstantEmails(prisma: PrismaClient, projectId: string, emails: Awaited<ReturnType<typeof enqueueInstantEventAlerts>>) {
  for (const email of emails) await notifyProjectMembersByEmail(prisma, projectId, email, { rule: "ALERT_RULE" });
}
