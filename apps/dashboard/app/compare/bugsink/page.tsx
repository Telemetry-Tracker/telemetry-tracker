import { ProductComparison } from "@/app/components/marketing/guides/ProductComparison";
import { marketingGuideMetadata } from "@/lib/marketing-guide-metadata";
import { COMPARISONS } from "@/lib/product-comparisons";

const PATH = "/compare/bugsink";
const TITLE = "Telemetry Tracker vs Bugsink";

export function generateMetadata() {
  return marketingGuideMetadata({
    title: TITLE,
    description: COMPARISONS.bugsink.description,
    path: PATH,
    omitBrandSuffix: true,
  });
}

export default function ComparePage() {
  return <ProductComparison comparison="bugsink" title={TITLE} />;
}
