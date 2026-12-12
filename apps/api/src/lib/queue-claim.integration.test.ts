import { afterEach, describe, expect, it, vi } from "vitest";
import { claimNextAlertWebhookDelivery } from "./alert-webhook-delivery-job.js";
import { claimNextBriefGenerationJob } from "./brief-generation-job.js";
import { processNextAlertWebhookDelivery } from "./alert-webhook-worker.js";
import { prisma } from "./db.js";

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("atomic queue claims", () => {
  const now = new Date("2026-07-01T12:00:00.000Z");
  const past = new Date(now.getTime() - 1_000);
  const future = new Date(now.getTime() + 1_000);
  let organizationId: string | undefined;

  async function createOrganization() {
    const organization = await prisma.organization.create({ data: { name: "Queue claim audit" } });
    organizationId = organization.id;
    return organization.id;
  }

  afterEach(async () => {
    if (organizationId) {
      await prisma.organization.delete({ where: { id: organizationId } });
      organizationId = undefined;
    }
  });

  it("claims a due webhook once and preserves retry and ambiguous-delivery rules", async () => {
    const project = await prisma.project.create({
      data: { name: "Queue claim", slug: "queue-claim", organization_id: await createOrganization() },
    });
    const webhook = await prisma.projectWebhook.create({
      data: { project_id: project.id, url: "https://synthetic.example.invalid", provider: "TELEGRAM" },
    });
    const data = { project_id: project.id, webhook_id: webhook.id, next_attempt_at: past };
    const due = await prisma.alertWebhookDelivery.create({
      data: { ...data, dedupe_key: "due", status: "FAILED", attempt: 1, error: "retry", http_status: 503 },
    });
    const skipped = await prisma.alertWebhookDelivery.createManyAndReturn({
      data: [
        { ...data, dedupe_key: "later", next_attempt_at: future },
        { ...data, dedupe_key: "live", status: "PROCESSING", lease_expires_at: future },
        { ...data, dedupe_key: "webhook:test:expired", status: "PROCESSING", lease_expires_at: past },
        { ...data, dedupe_key: "immediate:event:expired", status: "PROCESSING", lease_expires_at: past },
        { ...data, dedupe_key: "business:expired", status: "PROCESSING", lease_expires_at: past },
      ],
    });

    const claims = await Promise.all(["a", "b"].map((workerId) =>
      claimNextAlertWebhookDelivery(prisma, { workerId, now })
    ));
    const claimed = claims.filter((row) => row !== null);
    expect(claimed).toMatchObject([{
      id: due.id,
      status: "PROCESSING",
      attempt: 2,
      attemptChargedOnClaim: true,
      error: null,
      httpStatus: null,
    }]);

    await prisma.alertWebhookDelivery.update({ where: { id: due.id }, data: { lease_expires_at: past } });
    expect(await claimNextAlertWebhookDelivery(prisma, { workerId: "reclaim", now }))
      .toMatchObject({ id: due.id, leaseOwner: "reclaim", attempt: 2, attemptChargedOnClaim: false });
    expect(await claimNextAlertWebhookDelivery(prisma, { workerId: "none", now })).toBeNull();
    expect(await prisma.alertWebhookDelivery.count({
      where: { id: { in: skipped.map((row) => row.id) }, lease_owner: null },
    })).toBe(skipped.length);
  });

  it("never sends a delivery with a destination or alert from another project", async () => {
    const organization_id = await createOrganization();
    const [project, neighbor] = await Promise.all(["owner", "neighbor"].map((name) =>
      prisma.project.create({ data: { name, slug: name, organization_id } })
    ));
    const [own, foreign] = await Promise.all([project, neighbor].map(async ({ id: project_id }) => {
      const webhook = await prisma.projectWebhook.create({
        data: { project_id, url: "https://synthetic.example.invalid/fixture" },
      });
      const alert = await prisma.alertEvent.create({
        data: { project_id, rule: "ALERT_RULE", title: "Synthetic alert", body: "Synthetic", dedupe_key: "fixture" },
      });
      return { webhook, alert };
    }));
    const deliveries = await prisma.alertWebhookDelivery.createManyAndReturn({
      data: [
        { webhook_id: foreign.webhook.id, alert_event_id: own.alert.id, dedupe_key: "foreign-destination" },
        { webhook_id: own.webhook.id, alert_event_id: foreign.alert.id, dedupe_key: "foreign-alert" },
      ].map((row) => ({ ...row, project_id: project.id, next_attempt_at: past })),
    });
    const sendImpl = vi.fn(async () => ({ ok: true as const, httpStatus: 204 }));
    for (const workerId of ["one", "two"]) {
      expect(await processNextAlertWebhookDelivery({ prisma, workerId, now: () => now, sendImpl }))
        .toMatchObject({ status: "failed", terminal: "DEAD" });
    }
    expect(sendImpl).not.toHaveBeenCalled();
    expect(await prisma.alertWebhookDelivery.count({
      where: { id: { in: deliveries.map(({ id }) => id) }, status: "DEAD" },
    })).toBe(2);
  });

  it("claims the oldest eligible brief once and skips a live lease", async () => {
    const organization_id = await createOrganization();
    const data = { organization_id, presentation_hash: "presentation", response_schema_version: "1", request_until: now };
    await prisma.briefGenerationJob.create({
      data: { ...data, content_hash: "live", request_id: "live", status: "PROCESSING", lease_expires_at: future, created_at: past },
    });
    const job = await prisma.briefGenerationJob.create({
      data: { ...data, content_hash: "ready", request_id: "ready", created_at: now },
    });

    const claims = await Promise.all(["a", "b"].map((workerId) =>
      claimNextBriefGenerationJob(prisma, { workerId, now })
    ));
    expect(claims.filter((row) => row !== null)).toMatchObject([{ id: job.id, attemptCount: 1 }]);
    await prisma.briefGenerationJob.update({ where: { id: job.id }, data: { lease_expires_at: past } });
    expect(await claimNextBriefGenerationJob(prisma, { workerId: "reclaim", now }))
      .toMatchObject({ id: job.id, leaseOwner: "reclaim", attemptCount: 2 });
  });
});
