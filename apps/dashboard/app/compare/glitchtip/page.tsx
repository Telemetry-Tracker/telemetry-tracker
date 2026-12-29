import { ProductComparison } from "@/app/components/marketing/guides/ProductComparison";
import { marketingGuideMetadata } from "@/lib/marketing-guide-metadata";
import { COMPARISONS } from "@/lib/product-comparisons";

const PATH = "/compare/glitchtip";
const TITLE = "Telemetry Tracker vs GlitchTip";

export function generateMetadata() {
  return marketingGuideMetadata({
    title: TITLE,
    description: COMPARISONS.glitchtip.description,
    path: PATH,
    omitBrandSuffix: true,
  });
}

export default function ComparePage() {
  return <ProductComparison comparison="glitchtip" title={TITLE} />;
}
