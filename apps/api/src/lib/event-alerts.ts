import type { DashboardNotificationItem } from "./dashboard-notifications.js";
import { createHash, randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { parseStoredConditions, resolveDestinationIds } from "./alert-rules.js";
import { enqueueAlertWebhookDeliveries } from "./alert-webhook-dispatch.js";
import { notifyProjectMembersByEmail } from "./notification-email-dispatch.js";

type Trigger = { app: string; name: string; environment: string | null; properties?: unknown };
type Binding = { id: string; label: string };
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
  const result = new Map<string, Binding[]>();
  for (const e of tuples) {
    const bindings = new Map<string, Binding>();
    for (const candidate of candidates) {
      const parsed = parseStoredConditions(candidate.conditions);
      const c = parsed.conditions[0];
      if (parsed.skippedUnknown || parsed.conditions.length !== 1 || c?.type !== "EVENT_RECEIVED" ||
        c.app !== e.app || c.eventName !== e.name || (c.environment !== null && c.environment !== e.environment)) continue;
      if (!Array.isArray(candidate.destination_ids)) continue;
      for (const destination of candidate.destination_ids) {
        if (typeof destination !== "string" || (destination !== "project-email" && !/^[0-9a-f-]{36}$/i.test(destination))) continue;
        if (!bindings.has(destination)) bindings.set(destination, { id: destination, label: candidate.name });
      }
    }
    if (bindings.size) result.set(instantTriggerKey(e), [...bindings.values()].sort((a,b) => a.id.localeCompare(b.id)));
  }
  return result;
}

export function instantTriggerKey(e: Trigger) {
  return JSON.stringify([e.app, e.name, e.environment]);
}

const body = "The event selected in this alert rule was received.";
const href = "/dashboard/alerts";
export async function enqueueInstantEventAlerts(tx: Prisma.TransactionClient, projectId: string, eventId: string,
  trigger: Trigger, notificationKey: string | undefined, bindings: Binding[]) {
  const emails: DashboardNotificationItem[] = [];
  if (eventIsInternal(trigger.properties)) return emails;
  for (const binding of bindings) {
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
