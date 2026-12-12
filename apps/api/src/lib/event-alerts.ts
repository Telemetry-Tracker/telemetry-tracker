import type { DashboardNotificationItem } from "./dashboard-notifications.js";
import { createHash, randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { parseStoredConditions, resolveDestinationIds } from "./alert-rules.js";
import { enqueueAlertWebhookDeliveries } from "./alert-webhook-dispatch.js";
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
        if (typeof destination !== "string" || (destination !== "project-email" && !/^[0-9a-f-]{36}$/i.test(destination))) continue;
        const existing = bindings.get(destination);
        // An unrestricted overlapping rule must still deliver events without a receipt.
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
  // The trusted checkout producer supplies a receipt generated from its server-side
  // session ID. Never display that receipt or the incoming property itself.
  if (trigger.name !== "checkout_started" || trigger.environment !== "production" || trigger.platform !== "web"
    || !isReceipt(notificationKey)
    || typeof trigger.properties !== "object" || trigger.properties === null) return undefined;
  const { product } = trigger.properties as Record<string, unknown>;
  return typeof product === "string" ? products.get(product) : undefined;
}

export async function enqueueInstantEventAlerts(tx: Prisma.TransactionClient, projectId: string, eventId: string,
  trigger: Trigger, notificationKey: string | undefined, bindings: Binding[]) {
  const emails: DashboardNotificationItem[] = [];
  if (eventIsInternal(trigger.properties)) return emails;
  bindings = bindings.filter(binding => !binding.requiresReceipt || isReceipt(notificationKey));
  if (!bindings.length) return emails;
  const baseBody = `Event received: ${trigger.name} (application: ${trigger.app}).`;
  const product = checkoutProductLabel(trigger, notificationKey);
  const webhookIds = product ? bindings.map(binding => binding.id).filter(id => id !== "project-email") : [];
  const telegramIds = webhookIds.length ? new Set((await tx.projectWebhook.findMany({
    where: { project_id: projectId, id: { in: webhookIds }, provider: "TELEGRAM", enabled: true, deleted_at: null },
    select: { id: true },
  })).map(webhook => webhook.id)) : undefined;
  for (const binding of bindings) {
    const body = product && telegramIds?.has(binding.id)
      ? `${baseBody}\nProduct: ${product}`
      : baseBody;
    const hash = createHash("sha256").update(JSON.stringify([
      // Using an opaque optional receipt, not the ingest API credential.
      binding.id, instantTriggerKey(trigger), notificationKey ?? eventId,
    ])).digest("hex");
    const dedupeKey = `immediate:event:${hash}`;
    const destinations = resolveDestinationIds([binding.id]);
    const id = randomUUID();
    const firedAt = new Date();
    const created = await tx.alertEvent.createMany({
      data: { id, project_id: projectId, rule: "ALERT_RULE", title: binding.label, body, href, dedupe_key: dedupeKey, fired_at: firedAt },
      skipDuplicates: true,
    });
    if (!created.count) continue;
    if (destinations.email) emails.push({ id: dedupeKey, type: "alert" as const, title: binding.label, body, href, occurredAt: firedAt.toISOString() });
    else await enqueueAlertWebhookDeliveries(tx, {
      projectId, alertEventId: id, webhookIds: destinations.webhookIds, dedupeKey,
    });
  }
  return emails;
}

export async function deliverInstantEmails(prisma: PrismaClient, projectId: string, emails: Awaited<ReturnType<typeof enqueueInstantEventAlerts>>) {
  for (const email of emails) await notifyProjectMembersByEmail(prisma, projectId, email, { rule: "ALERT_RULE" });
}
