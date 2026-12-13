"use client";

import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import {
  createBillingCheckoutAction,
  createBillingPortalAction,
} from "@/app/dashboard/actions";
import { FormFeedback, SettingsBtn } from "@/app/components/dashboard/settings/settings-ui";
import {
  billingUpgradeActions,
  formatPlanPriceEur,
  PLAN_LIST_PRICES_EUR,
} from "@/lib/plan-pricing";

export function OrganizationBillingActions({
  organizationId,
  canManageBilling,
  hasStripeCustomer,
  planTier,
}: {
  organizationId: string;
  canManageBilling: boolean;
  hasStripeCustomer: boolean;
  planTier: string;
}) {
  const { pending, feedback, submit } = useFormSubmission();
  const upgrades = billingUpgradeActions(planTier);
  const hasUpgradeCta = upgrades.showPro || upgrades.showBusiness;

  if (!canManageBilling) return null;

  function openBilling(tier?: "PRO" | "BUSINESS") {
    void submit(async () => {
      const result = tier && !hasStripeCustomer
        ? await createBillingCheckoutAction(organizationId, tier)
        : await createBillingPortalAction(organizationId);
      if (!result.ok) return { kind: "error", message: result.error };
      window.location.href = result.url;
      return { kind: "success", message: "Opening Stripe." };
    });
  }

  if (!hasUpgradeCta && !hasStripeCustomer) return null;

  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <div className="w-full"><FormFeedback feedback={feedback} />{pending && <p role="status">Opening Stripe…</p>}</div>
      {upgrades.showPro ? (
        <SettingsBtn
          type="button"
          variant={upgrades.primaryUpgrade === "PRO" ? "primary" : "outline"}
          disabled={pending}
          onClick={() => openBilling("PRO")}
        >
          {hasStripeCustomer ? "Change to" : "Upgrade to"} Pro ({formatPlanPriceEur(PLAN_LIST_PRICES_EUR.PRO)}/mo)
        </SettingsBtn>
      ) : null}
      {upgrades.showBusiness ? (
        <SettingsBtn
          type="button"
          variant={upgrades.primaryUpgrade === "BUSINESS" ? "primary" : "outline"}
          disabled={pending}
          onClick={() => openBilling("BUSINESS")}
        >
          {hasStripeCustomer ? "Change to" : "Upgrade to"} Business ({formatPlanPriceEur(PLAN_LIST_PRICES_EUR.BUSINESS)}/mo)
        </SettingsBtn>
      ) : null}
      {hasStripeCustomer ? (
        <SettingsBtn
          type="button"
          variant={hasUpgradeCta ? "outline" : "primary"}
          disabled={pending}
          onClick={() => openBilling()}
        >
          Manage billing
        </SettingsBtn>
      ) : null}
    </div>
  );
}
