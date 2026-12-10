import { notifyNativeBusiness } from "../lib/business-telegram.js";
import type { FastifyInstance, FastifyPluginOptions } from "fastify";
import Stripe from "stripe";
import { PlanTier, Prisma } from "@prisma/client";
import { prisma } from "../lib/db.js";
import { requireSessionUser } from "../lib/auth-session.js";
import {
  canManageMembers,
  getMembershipRoleForOrganization,
} from "../lib/org-permissions.js";
import { dashboardOriginOrNull } from "../lib/dashboard-origin.js";
import { stripePriceIdForTier } from "../lib/stripe-price-config.js";
import { canWriteAffiliateTtMetadata } from "../lib/organization-attribution.js";
import { updateExistingCustomerReferralMetadata } from "../lib/affiliate-customer-metadata.js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function stripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  return new Stripe(key);
}

function parseUpgradeTier(raw: unknown): "PRO" | "BUSINESS" | null {
  if (raw === "PRO" || raw === PlanTier.PRO) return "PRO";
  if (raw === "BUSINESS" || raw === PlanTier.BUSINESS) return "BUSINESS";
  return null;
}

/** Resolve Stripe customer id without holding a row lock across Stripe API calls. */
async function resolveStripeCustomerId(
  stripe: Stripe,
  orgId: string
): Promise<string | null> {
  const unlocked = await prisma.organization.findFirst({
    where: { id: orgId, deleted_at: null },
    select: { stripe_customer_id: true, name: true },
  });
  if (!unlocked) return null;
  if (unlocked.stripe_customer_id) return unlocked.stripe_customer_id;

  const pendingCreate = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`SELECT 1 FROM "Organization" WHERE id = ${orgId} FOR UPDATE`
    );
    const org = await tx.organization.findFirst({
      where: { id: orgId, deleted_at: null },
      select: { stripe_customer_id: true, name: true },
    });
    if (!org) return null;
    if (org.stripe_customer_id) {
      return { kind: "existing" as const, customerId: org.stripe_customer_id };
    }
    return { kind: "create" as const, orgName: org.name };
  });
  if (!pendingCreate) return null;
  if (pendingCreate.kind === "existing") return pendingCreate.customerId;

      const customer = await stripe.customers.create({
    name: pendingCreate.orgName,
    metadata: { organization_id: orgId },
  });

  const savedId = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`SELECT 1 FROM "Organization" WHERE id = ${orgId} FOR UPDATE`
    );
    const org = await tx.organization.findFirst({
      where: { id: orgId, deleted_at: null },
      select: { stripe_customer_id: true },
    });
    if (!org) return null;
    if (org.stripe_customer_id) return org.stripe_customer_id;
    await tx.organization.update({
      where: { id: orgId },
      data: { stripe_customer_id: customer.id },
    });
    return customer.id;
  });
  return savedId;
}

/**
 * Stripe Checkout + Billing Portal for organization owners.
 * Requires STRIPE_SECRET_KEY and price ids STRIPE_PRICE_PRO / STRIPE_PRICE_BUSINESS.
 */
export async function billingRoutes(
  app: FastifyInstance,
  _opts: FastifyPluginOptions
): Promise<void> {
  app.post<{ Params: { orgId: string } }>(
    "/meta/organizations/:orgId/billing/checkout",
    async (request, reply) => {
      const stripe = stripeClient();
      if (!stripe) {
        return reply.status(503).send({ error: "Stripe is not configured" });
      }
      const session = await requireSessionUser(request, reply);
      if (!session) return;
      const orgId = request.params.orgId.trim();
      if (!UUID_RE.test(orgId)) {
        return reply.status(400).send({ error: "Invalid organization id" });
      }
      const role = await getMembershipRoleForOrganization(session.userId, orgId);
      if (!canManageMembers(role)) {
        return reply.status(403).send({ error: "Forbidden" });
      }
      const body = (request.body ?? {}) as { planTier?: string };
      const tier = parseUpgradeTier(body.planTier);
      if (!tier) {
        return reply.status(400).send({ error: "planTier must be PRO or BUSINESS" });
      }

      // Check current subscription status - NEVER create checkout if subscription exists
      const org = await prisma.organization.findFirst({
        where: { id: orgId, deleted_at: null },
        select: { 
          plan_tier: true, 
          stripe_subscription_id: true, 
          stripe_subscription_status: true 
        },
      });
      if (!org) {
        return reply.status(404).send({ error: "Organization not found" });
      }

      const currentTier = org.plan_tier.toUpperCase();
      const hasActiveSubscription = 
        org.stripe_subscription_id && 
        ["active", "trialing", "past_due", "incomplete", "unpaid"].includes(
          org.stripe_subscription_status?.toLowerCase() ?? ""
        );

      // If org has ANY subscription, block checkout and direct to portal
      if (hasActiveSubscription) {
        if (currentTier === tier) {
          // Same tier: clear status message
          return reply.status(400).send({ 
            error: `Organization is already on the ${tier} plan`,
            code: "ALREADY_ON_PLAN",
          });
        }
        // Different tier: must use portal to change subscription
        return reply.status(400).send({ 
          error: "Plan changes for existing subscriptions must be managed through the billing portal",
          code: "USE_BILLING_PORTAL",
          details: {
            currentPlan: currentTier,
            requestedPlan: tier,
            action: "upgrade_or_downgrade",
          },
        });
      }

      const priceId = stripePriceIdForTier(tier);
      if (!priceId) {
        return reply.status(503).send({ error: "Stripe price not configured for this tier" });
      }

      const customerId = await resolveStripeCustomerId(stripe, orgId);
      if (!customerId) {
        return reply.status(404).send({ error: "Organization not found" });
      }

      const origin = dashboardOriginOrNull();
      if (!origin) {
        return reply.status(503).send({ error: "Dashboard origin is not configured" });
      }

      // Update Customer metadata if org is referred but Customer lacks affiliate metadata
      const { isAffiliateFeatureEnabled } = await import("../lib/affiliates-feature-flag.js");
      if (isAffiliateFeatureEnabled()) {
        try {
          const referral = await prisma.organizationReferral.findUnique({
            where: { organization_id: orgId },
            select: {
              affiliate_id: true,
              status: true,
              needs_attention: true,
              attention_reason: true,
            },
          });
          // Backfill only when !isPayoutHold (shared Customer update helper).
          if (referral) {
            const synced = await updateExistingCustomerReferralMetadata(
              stripe,
              orgId,
              customerId,
              referral
            );
            if (synced === "updated") {
              request.log.info(
                { customerId, orgId },
                "Updated Customer metadata with referral info at checkout"
              );
            }
          }
        } catch (err) {
          // Log error but don't fail checkout
          request.log.error(
            { err, orgId },
            "Failed to update Customer metadata at checkout"
          );
        }
      }

      // Build metadata (always include organization_id for backward compatibility)
      const metadata: Record<string, string> = {
        organization_id: orgId,
        plan_tier: tier,
      };

      // Add affiliate metadata only when feature is enabled
      if (isAffiliateFeatureEnabled()) {
        try {
          const orgReferral = await prisma.organizationReferral.findUnique({
            where: { organization_id: orgId },
            select: {
              status: true,
              affiliate_id: true,
              needs_attention: true,
              attention_reason: true,
            },
          });

          if (orgReferral && canWriteAffiliateTtMetadata(orgReferral)) {
            metadata.tt_org_id = orgId;
            metadata.tt_affiliate_id = orgReferral.affiliate_id!;
          }
        } catch (err) {
          request.log.warn({ err, orgId }, "Failed to fetch referral at checkout metadata build");
        }
      }

      const sessionParams: Stripe.Checkout.SessionCreateParams = {
        mode: "subscription",
        customer: customerId,
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: `${origin}/dashboard/settings/organization?billing=success`,
        cancel_url: `${origin}/dashboard/settings/organization?billing=canceled`,
        metadata,
        subscription_data: {
          metadata,
        },
      };

      const checkout = await stripe.checkout.sessions.create(sessionParams);

      if (!checkout.url) {
        return reply.status(500).send({ error: "Could not create checkout session" });
      }
      await notifyNativeBusiness(prisma, "checkout_started", checkout.id, { enabled: checkout.livemode, orgId }).catch(() =>
        request.log.warn("Could not enqueue business checkout notification")
      );
      return reply.send({ url: checkout.url });
    }
  );

  app.post<{ Params: { orgId: string } }>(
    "/meta/organizations/:orgId/billing/portal",
    async (request, reply) => {
      const stripe = stripeClient();
      if (!stripe) {
        return reply.status(503).send({ error: "Stripe is not configured" });
      }
      const session = await requireSessionUser(request, reply);
      if (!session) return;
      const orgId = request.params.orgId.trim();
      if (!UUID_RE.test(orgId)) {
        return reply.status(400).send({ error: "Invalid organization id" });
      }
      const role = await getMembershipRoleForOrganization(session.userId, orgId);
      if (!canManageMembers(role)) {
        return reply.status(403).send({ error: "Forbidden" });
      }

      const org = await prisma.organization.findFirst({
        where: { id: orgId, deleted_at: null },
        select: { stripe_customer_id: true },
      });
      if (!org?.stripe_customer_id) {
        return reply.status(400).send({ error: "No Stripe customer for this organization" });
      }

      const origin = dashboardOriginOrNull();
      if (!origin) {
        return reply.status(503).send({ error: "Dashboard origin is not configured" });
      }
      const portal = await stripe.billingPortal.sessions.create({
        customer: org.stripe_customer_id,
        return_url: `${origin}/dashboard/settings/organization`,
      });
      return reply.send({ url: portal.url });
    }
  );
}
