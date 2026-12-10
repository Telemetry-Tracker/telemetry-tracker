"use server";

import { dashboardApiFetchFromCookies } from "@/lib/dashboard-api";
import { AFFILIATE_TERMS_VERSION, isAffiliateProgramEnabled } from "@/lib/affiliate-program";

type EnrollmentResult = { ok: true; code: string } | { ok: false; error: string };

export async function enrollAffiliate(input: {
  accepted: boolean;
  termsVersion: string;
}): Promise<EnrollmentResult> {
  if (!isAffiliateProgramEnabled()) return { ok: false, error: "Affiliate enrollment is closed." };
  if (input?.accepted !== true) return { ok: false, error: "Accept the affiliate terms to join." };
  if (input.termsVersion !== AFFILIATE_TERMS_VERSION) {
    return { ok: false, error: "The affiliate terms have changed. Reload the page and review the current terms." };
  }

  try {
    const response = await dashboardApiFetchFromCookies("/api/affiliate-enrollment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accepted: input.accepted, termsVersion: input.termsVersion }),
    }, { omitOrganizationHeader: true, omitProjectHeader: true });
    const data = (await response.json()) as { code?: string; error?: string };
    if (response.ok && data.code) return { ok: true, code: data.code };
    if (response.status === 401) return { ok: false, error: "Sign in again to join the affiliate program." };
    if (response.status < 500 && data.error) return { ok: false, error: data.error };
  } catch {
    // Network failures and unavailable API instances can be retried safely.
  }
  return { ok: false, error: "Could not create your affiliate link. Please try again." };
}
