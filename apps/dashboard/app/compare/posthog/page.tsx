import { ProductComparison } from "@/app/components/marketing/guides/ProductComparison";
import { marketingGuideMetadata } from "@/lib/marketing-guide-metadata";
import { COMPARISONS } from "@/lib/product-comparisons";

const PATH = "/compare/posthog";
const TITLE = "Telemetry Tracker vs PostHog";

export function generateMetadata() {
  return marketingGuideMetadata({
    title: TITLE,
    description: COMPARISONS.posthog.description,
    path: PATH,
    omitBrandSuffix: true,
  });
}

export default function ComparePage() {
  return <ProductComparison comparison="posthog" title={TITLE} />;
}
