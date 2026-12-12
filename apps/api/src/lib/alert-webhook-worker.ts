import { openTelegramUrl } from "./telegram-webhook-secret.js";
import { businessSettings } from "./business-telegram-config.js";
/**
 * Alert webhook delivery worker — claim PENDING/FAILED rows, DNS-pin SSRF check, POST, retry/DEAD.
 */
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import {
  buildAlertDeliveryBody,
  providerUsesSigningSecret,
} from "./alert-webhook-channel-payload.js";
import {
  buildAlertWebhookPayload,
  postWebhookOnce,
  signWebhookBody,
  WEBHOOK_MAX_ATTEMPTS,
  type WebhookDnsLookup,
  type WebhookSendImpl,
} from "./alert-webhook-dispatch.js";
import {
  claimNextAlertWebhookDelivery,
  abandonExpiredTestWebhookDeliveries,
  completeAlertWebhookDelivery,
  failAlertWebhookDeliveryAttempt,
  finalizeAlertWebhookDeliverySuccess,
  releaseAlertWebhookDeliveryClaim,
  renewAlertWebhookDeliveryLease,
  type AlertWebhookDeliveryClaim,
} from "./alert-webhook-delivery-job.js";

export type AlertWebhookWorkerDeps = {
  prisma: PrismaClient;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
  workerId?: string;
  sendImpl?: WebhookSendImpl;
  lookupFn?: WebhookDnsLookup;
};

export type AlertWebhookWorkerProcessResult =
  | { status: "idle" }
  | { status: "success"; deliveryId: string }
  | { status: "failed"; deliveryId: string; terminal: "FAILED" | "DEAD"; error: string };

export async function processNextAlertWebhookDelivery(
  deps: AlertWebhookWorkerDeps
): Promise<AlertWebhookWorkerProcessResult> {
  const nowFn = deps.now ?? (() => new Date());
  const now = nowFn();
  const workerId = deps.workerId ?? `alert-webhook-worker-${randomUUID()}`;

  // Best-effort: clear stuck test rows before claiming real work (no re-POST).
  await abandonExpiredTestWebhookDeliveries(deps.prisma, { now });

  const job = await claimNextAlertWebhookDelivery(deps.prisma, {
    workerId,
    now,
    env: deps.env,
  });
  if (!job) {
    return { status: "idle" };
  }

  return deliverClaimedAlertWebhook(deps, job, workerId, nowFn);
}

async function deliverClaimedAlertWebhook(
  deps: AlertWebhookWorkerDeps,
  job: AlertWebhookDeliveryClaim,
  workerId: string,
  nowFn: () => Date
): Promise<AlertWebhookWorkerProcessResult> {
  const webhook = await deps.prisma.projectWebhook.findFirst({
    where: { id: job.webhookId, project_id: job.projectId, deleted_at: null },
    select: {
      id: true,
      url: true,
      signing_secret: true,
      enabled: true,
      provider: true,
      config: true,
    },
  });

  const business = job.dedupeKey.startsWith("business:");
  const target = business ? businessSettings(deps.env) : null;
  if (!webhook || !webhook.enabled || (business && (
    webhook.provider !== "TELEGRAM" || target?.projectId !== job.projectId || target.webhookId !== job.webhookId
  ))) {
    const terminal = await failAlertWebhookDeliveryAttempt(deps.prisma, {
      deliveryId: job.id,
      workerId,
      attempt: WEBHOOK_MAX_ATTEMPTS,
      httpStatus: null,
      error: webhook ? "Webhook disabled" : "Webhook not found",
      now: nowFn(),
    });
    return {
      status: "failed",
      deliveryId: job.id,
      terminal: terminal ?? "DEAD",
      error: webhook ? "Webhook disabled" : "Webhook not found",
    };
  }

  // Real queue rows always have an alert event. Null means deleted event (SetNull)
  // or a test delivery that should never have been claimed — never invent a payload.
  if (!job.alertEventId) {
    const terminal = await failAlertWebhookDeliveryAttempt(deps.prisma, {
      deliveryId: job.id,
      workerId,
      attempt: WEBHOOK_MAX_ATTEMPTS,
      httpStatus: null,
      error: "Alert event missing",
      now: nowFn(),
    });
    return {
      status: "failed",
      deliveryId: job.id,
      terminal: terminal ?? "DEAD",
      error: "Alert event missing",
    };
  }

  const event = await deps.prisma.alertEvent.findUnique({
    where: { id: job.alertEventId, project_id: job.projectId },
    select: {
      rule: true,
      title: true,
      body: true,
      href: true,
      fired_at: true,
    },
  });
  if (!event) {
    const terminal = await failAlertWebhookDeliveryAttempt(deps.prisma, {
      deliveryId: job.id,
      workerId,
      attempt: WEBHOOK_MAX_ATTEMPTS,
      httpStatus: null,
      error: "Alert event missing",
      now: nowFn(),
    });
    return {
      status: "failed",
      deliveryId: job.id,
      terminal: terminal ?? "DEAD",
      error: "Alert event missing",
    };
  }
  const rule = event.rule;
  const title = event.title;
  const body = event.body;
  const href = event.href;
  const firedAt = event.fired_at;

  const channelInput = {
    deliveryId: job.id,
    projectId: job.projectId,
    rule,
    title,
    body,
    href,
    dedupeKey: job.dedupeKey,
    firedAt,
  };
  const payload = buildAlertWebhookPayload(channelInput);
  const genericBody = JSON.stringify(payload);
  const deliveryBody = buildAlertDeliveryBody(
    webhook.provider,
    channelInput,
    genericBody,
    webhook.config
  );
  if (!deliveryBody.ok) {
    const terminal = await failAlertWebhookDeliveryAttempt(deps.prisma, {
      deliveryId: job.id,
      workerId,
      attempt: WEBHOOK_MAX_ATTEMPTS,
      httpStatus: null,
      error: deliveryBody.error,
      now: nowFn(),
    });
    return {
      status: "failed",
      deliveryId: job.id,
      terminal: terminal ?? "DEAD",
      error: deliveryBody.error,
    };
  }
  const noAmbiguousRetry = business || (webhook.provider === "TELEGRAM" && job.dedupeKey.startsWith("immediate:event:"));
  const bodyJson = deliveryBody.body;
  const signature =
    webhook.signing_secret && providerUsesSigningSecret(webhook.provider)
      ? signWebhookBody(bodyJson, webhook.signing_secret)
      : null;

  const sendImpl =
    deps.sendImpl ??
    (async (input) =>
      postWebhookOnce(input.url, input.body, input.signature, input.deliveryId, {
        lookupFn: input.lookupFn ?? deps.lookupFn,
      }));

  // Renew before DNS+POST so a slow resolver or hung recipient cannot expire
  // the lease mid-flight and leave a successful delivery stuck in PROCESSING
  // (duplicate on reclaim). Lease minimum covers DNS timeout + POST + margin.
  const leaseHeld = await renewAlertWebhookDeliveryLease(deps.prisma, {
    deliveryId: job.id,
    workerId,
    now: nowFn(),
    env: deps.env,
  });
  if (!leaseHeld) {
    // Best-effort release (same ownership guard as renew). If another worker
    // already reclaimed, this is a no-op; otherwise clear PROCESSING immediately
    // without burning the claim's attempt toward DEAD.
    await releaseAlertWebhookDeliveryClaim(deps.prisma, {
      deliveryId: job.id,
      workerId,
      error: "Lease lost before delivery",
      now: nowFn(),
      undoAttemptIncrement: job.attemptChargedOnClaim,
    });
    return {
      status: "failed",
      deliveryId: job.id,
      terminal: "FAILED",
      error: "Lease lost before delivery",
    };
  }

  const telegram = webhook.provider === "TELEGRAM";
  let result;
  if (telegram) {
    try {
      result = await sendImpl({ url: openTelegramUrl(webhook.url), body: bodyJson, signature, deliveryId: job.id, lookupFn: deps.lookupFn });
    } catch { result = { ok: false as const, error: "Telegram destination secret or delivery unavailable", httpStatus: null }; }
  } else {
    result = await sendImpl({ url: webhook.url, body: bodyJson, signature, deliveryId: job.id, lookupFn: deps.lookupFn });
  }

  if (result.ok) {
    const completed = await completeAlertWebhookDelivery(deps.prisma, {
      deliveryId: job.id,
      workerId,
      httpStatus: result.httpStatus,
    }).catch(() => false);
    if (completed) {
      return { status: "success", deliveryId: job.id };
    }
    // HTTP already succeeded — finalize SUCCESS without the lease (retry +
    // force-by-id) so the row cannot stay PROCESSING and be reclaimed for a
    // duplicate POST.
    const finalized = await finalizeAlertWebhookDeliverySuccess(deps.prisma, {
      deliveryId: job.id,
      httpStatus: result.httpStatus,
    });
    if (finalized) {
      return { status: "success", deliveryId: job.id };
    }
    // The remote accepted the POST, but its final status could not be persisted.
    return {
      status: "failed",
      deliveryId: job.id,
      terminal: "FAILED",
      error: "Could not finalize successful delivery",
    };
  }

  const terminal = await failAlertWebhookDeliveryAttempt(deps.prisma, {
    deliveryId: job.id,
    workerId,
    attempt: noAmbiguousRetry && result.httpStatus !== 429 ? WEBHOOK_MAX_ATTEMPTS : job.attempt,
    httpStatus: result.httpStatus,
    error: telegram ? "Telegram delivery failed or unconfirmed" : result.error,
    now: nowFn(),
  });

  return {
    status: "failed",
    deliveryId: job.id,
    terminal: terminal ?? "DEAD",
    error: telegram ? "Telegram delivery failed or unconfirmed" : result.error,
  };
}
