import { notFound } from "next/navigation";
import { AffiliateTermsContent } from "@/app/components/marketing/affiliates/AffiliateTermsContent";
import { ArchivedAffiliateTerms20261006 } from "@/app/components/marketing/affiliates/ArchivedAffiliateTerms20261006";
import {
  AFFILIATE_TERMS_VERSION,
  PREVIOUS_AFFILIATE_TERMS_VERSION,
  isAffiliateProgramEnabled,
} from "@/lib/affiliate-program";
import { getDashboardSessionId } from "@/lib/dashboard-project";

export const metadata = { robots: { index: false, follow: true } };

export default async function AffiliateTermsEditionPage({
  params,
}: {
  params: Promise<{ version: string }>;
}) {
  if (!isAffiliateProgramEnabled()) notFound();
  const { version } = await params;
  if (version !== AFFILIATE_TERMS_VERSION && version !== PREVIOUS_AFFILIATE_TERMS_VERSION) {
    notFound();
  }
  const isAuthenticated = Boolean(await getDashboardSessionId());
  if (version === PREVIOUS_AFFILIATE_TERMS_VERSION) {
    return <ArchivedAffiliateTerms20261006 isAuthenticated={isAuthenticated} />;
  }
  return <AffiliateTermsContent isAuthenticated={isAuthenticated} />;
}
