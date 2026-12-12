import type { PrismaClient, PlanTier } from "@prisma/client";
import type Stripe from "stripe";
import { subscriptionToOrgSyncPatch } from "./stripe-subscription-sync.js";
import { markWebhookProcessed } from "./webhook-dedupe.js";

type OrganizationState = {
  id: string;
  plan_tier: PlanTier;
  stripe_subscription_status: string | null;
  stripe_current_period_end: Date | null;
};

export async function syncClaimedStripeSubscription(
  prisma: PrismaClient,
  claim: { id: string; claimToken: string },
  subscriptionId: string,
  retrieve: (id: string) => Promise<Stripe.Subscription>
): Promise<{ completed: boolean; changedOrganizationId?: string }> {
  return prisma.$transaction(async (tx) => {
    const [owner] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "WebhookEvent"
      WHERE id = ${claim.id} AND status = 'processing' AND claim_token = ${claim.claimToken}
      FOR UPDATE
    `;
    if (!owner) return { completed: false };

    // Serialize the canonical reads as well as writes for this organization.
    const [org] = await tx.$queryRaw<OrganizationState[]>`
      SELECT id, plan_tier, stripe_subscription_status, stripe_current_period_end
      FROM "Organization" WHERE stripe_subscription_id = ${subscriptionId} AND deleted_at IS NULL
      FOR UPDATE
    `;
    let changedOrganizationId: string | undefined;
    if (org) {
      const current = await retrieve(subscriptionId);
      if (current.id !== subscriptionId) throw new Error("Unexpected Stripe subscription");
      const patch = subscriptionToOrgSyncPatch(current);
      const changed = patch.stripe_subscription_status !== org.stripe_subscription_status
        || patch.stripe_current_period_end?.getTime() !== org.stripe_current_period_end?.getTime()
        || (patch.plan_tier !== undefined && patch.plan_tier !== org.plan_tier);
      if (changed) {
        await tx.organization.update({ where: { id: org.id }, data: patch });
        changedOrganizationId = org.id;
      }
    }

    if (!await markWebhookProcessed(tx, claim.id, claim.claimToken)) {
      throw new Error("Stripe subscription claim changed during synchronization");
    }
    return { completed: true, changedOrganizationId };
  }, { maxWait: 2_000, timeout: 7_000 });
}
