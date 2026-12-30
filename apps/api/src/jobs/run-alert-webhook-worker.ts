import { abandonExpiredBusinessDeliveries } from "../lib/alert-webhook-delivery-job.js";
import { enqueueBusinessDigest } from "../lib/business-telegram.js";
/**
 * CLI: `pnpm --filter api alert-webhook-worker [-- --once]`
 * Requires `DATABASE_URL`. Claims PENDING/FAILED AlertWebhookDelivery rows and POSTs.
 */
import {
  resolveAlertWebhookWorkerPollMs,
} from "../lib/alert-webhook-dispatch.js";
import { prisma } from "../lib/db.js";
import { processNextAlertWebhookDelivery } from "../lib/alert-webhook-worker.js";
import { createWorkerReadiness, listenWorkerHealth } from "../lib/webhook-worker-health.js";
import type { Server } from "node:http";

const ONCE = process.argv.includes("--once");
const POLL_MS = resolveAlertWebhookWorkerPollMs(process.env);
const healthEnabled = process.env.WEBHOOK_WORKER_HEALTH === "1" && !ONCE;
const readiness = createWorkerReadiness(Math.max(60_000, POLL_MS * 3));
let server: Server | undefined;
let stopping = false;
let wake: (() => void) | undefined;

function requestStop(): void {
  if (stopping) return;
  stopping = true;
  readiness.drain();
  wake?.();
}

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`Usage: pnpm --filter api alert-webhook-worker [-- --once]

Options:
  --once      Process at most one delivery and exit
  --help, -h  Show this help

Environment:
  DATABASE_URL
  ALERT_WEBHOOK_WORKER_POLL_MS (default 1000)
  ALERT_WEBHOOK_WORKER_LEASE_MS (default 30000, min covers DNS + HTTPS timeout + margin)
  WEBHOOK_WORKER_HEALTH=1 (optional readiness endpoint; requires PORT)
`);
  process.exit(0);
}

function sleep(ms: number): Promise<void> {
  if (stopping) return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(() => { wake = undefined; resolve(); }, ms);
    wake = () => { clearTimeout(timer); wake = undefined; resolve(); };
  });
}

async function main(): Promise<void> {
  if (healthEnabled) {
    const port = Number(process.env.PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid worker health port");
    server = await listenWorkerHealth(readiness, port, process.env.HOST ?? "0.0.0.0");
  }
  let checkedMinute = -1;
  let probeFailures = 0;
  while (!stopping) {
    // A read-only probe can safely retry before any claim or send. A failure
    // inside the actual delivery loop is different: do not retry an ambiguous
    // in-flight delivery here; retain the existing fail-closed process exit.
    if (healthEnabled) {
      try {
        await prisma.$queryRaw`SELECT 1`;
        probeFailures = 0;
      } catch {
        readiness.failure();
        probeFailures += 1;
        await sleep(Math.min(30_000, 1000 * 2 ** Math.min(probeFailures - 1, 5)));
        continue;
      }
    }
    if (stopping) break;
    readiness.started();
    const now = new Date();
    const minute = Math.floor(now.getTime() / 60_000);
    if (minute !== checkedMinute) {
      checkedMinute = minute;
      await abandonExpiredBusinessDeliveries(prisma, now).catch(() =>
        console.error("Could not clear ambiguous Telegram deliveries"));
      if (process.env.BUSINESS_TELEGRAM) await enqueueBusinessDigest(prisma, now).catch(() =>
        console.error("Could not enqueue Telegram business digest"));
    }
    if (stopping) break;
    const result = await processNextAlertWebhookDelivery({ prisma });
    if (result.status === "failed" && result.error === "Could not finalize successful delivery") {
      // The recipient may already have accepted the send. Do not retry here.
      readiness.failure();
      throw new Error("Webhook delivery finalization unavailable");
    }
    readiness.completed();
    console.log(JSON.stringify({ ok: true, ...result, at: new Date().toISOString() }));
    if (ONCE) break;
    if (result.status === "idle") {
      await sleep(POLL_MS);
    }
  }

  readiness.drain();
  if (server) {
    server.closeIdleConnections();
    await new Promise<void>(resolve => server!.close(() => resolve()));
  }
  await prisma.$disconnect();
}

process.on("SIGTERM", requestStop);
process.on("SIGINT", requestStop);
main().catch(async () => {
  readiness.failure();
  readiness.drain();
  console.error("Webhook worker stopped unexpectedly");
  if (server) server.close();
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
