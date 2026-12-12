import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { prisma } from "./db.js";
import { syncClaimedStripeSubscription } from "./stripe-claimed-subscription.js";
import { dedupeWebhookEvent, markWebhookFailed } from "./webhook-dedupe.js";

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("claimed Stripe subscription reconciliation", () => {
  it("uses canonical state for distinct deliveries, fences lost claims and retries failed reads", async () => {
    const suffix = randomUUID();
    const subscriptionId = `sub_${suffix}`;
    const org = await prisma.organization.create({
      data: { name: "Synthetic Stripe ordering", stripe_subscription_id: subscriptionId },
    });
    const retrieve = vi.fn<(id: string) => Promise<Stripe.Subscription>>().mockResolvedValue({
      id: subscriptionId, status: "active", metadata: { plan_tier: "BUSINESS" }, items: { data: [] },
    } as unknown as Stripe.Subscription);
    async function claim(label: string) {
      const result = await dedupeWebhookEvent(prisma, "stripe", `evt_${suffix}_${label}`);
      if (result.kind !== "first_delivery") throw new Error("Missing claim");
      return result;
    }

    try {
      const newer = await claim("newer");
      expect(await syncClaimedStripeSubscription(prisma, newer, subscriptionId, retrieve))
        .toEqual({ completed: true, changedOrganizationId: org.id });
      const delayed = await claim("older");
      expect(await syncClaimedStripeSubscription(prisma, delayed, subscriptionId, retrieve))
        .toEqual({ completed: true, changedOrganizationId: undefined });
      expect((await prisma.organization.findUniqueOrThrow({ where: { id: org.id } })).plan_tier).toBe("BUSINESS");
      expect(await dedupeWebhookEvent(prisma, "stripe", `evt_${suffix}_older`)).toEqual({ kind: "duplicate" });

      const lost = await claim("recovered");
      await prisma.webhookEvent.update({
        where: { id: lost.id }, data: { locked_at: new Date(Date.now() - 11 * 60_000) },
      });
      const owner = await claim("recovered");
      const calls = retrieve.mock.calls.length;
      expect(await syncClaimedStripeSubscription(prisma, lost, subscriptionId, retrieve)).toEqual({ completed: false });
      expect(retrieve).toHaveBeenCalledTimes(calls);

      retrieve.mockRejectedValueOnce(new Error("Synthetic Stripe timeout"));
      await expect(syncClaimedStripeSubscription(prisma, owner, subscriptionId, retrieve))
        .rejects.toThrow("Synthetic Stripe timeout");
      expect((await prisma.webhookEvent.findUniqueOrThrow({ where: { id: owner.id } })).status).toBe("processing");
      expect((await prisma.organization.findUniqueOrThrow({ where: { id: org.id } })).plan_tier).toBe("BUSINESS");
      await markWebhookFailed(prisma, owner.id, owner.claimToken, "Synthetic Stripe timeout");
      const retry = await claim("recovered");
      expect(await syncClaimedStripeSubscription(prisma, retry, subscriptionId, retrieve))
        .toMatchObject({ completed: true });
    } finally {
      await prisma.webhookEvent.deleteMany({ where: { event_id: { startsWith: `evt_${suffix}_` } } });
      await prisma.organization.delete({ where: { id: org.id } });
    }
  });
});
