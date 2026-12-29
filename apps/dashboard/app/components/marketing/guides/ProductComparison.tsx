import Link from "next/link";
import { GuideCta } from "./GuideCta";
import { GuideJsonLd } from "./GuideJsonLd";
import { GuideRelatedLinks } from "./GuideRelatedLinks";
import { MarketingGuideLayout } from "./MarketingGuideLayout";
import { breadcrumbJsonLd, faqPageJsonLd, webPageJsonLd } from "@/lib/marketing-guide-metadata";
import { marketingSiteOrigin } from "@/lib/marketing-json-ld";
import { COMPARISONS, COMPARISON_REVIEW_DATE, TT_COMPARISON, type ComparisonKey } from "@/lib/product-comparisons";

export function ProductComparison({ comparison, title }: { comparison: ComparisonKey; title: string }) {
  const item = COMPARISONS[comparison];
  const path = `/compare/${comparison}`;
  const origin = marketingSiteOrigin();
  const rows = [
    { label: "Scope", field: "scope" },
    { label: "SDKs", field: "sdks" },
    { label: "Performance", field: "performance" },
    { label: "Alerts", field: "alerts" },
    { label: "Hosted pricing", field: "pricing" },
    { label: "Retention", field: "retention" },
    { label: "Hosting", field: "hosting" },
  ] as const;

  return (
    <>
      <GuideJsonLd data={[
        webPageJsonLd({ origin, path, name: title, description: item.description }),
        breadcrumbJsonLd(origin, [{ name: "Home", path: "" }, { name: title, path }]),
        faqPageJsonLd(item.faq),
      ]} />
      <MarketingGuideLayout kicker="Product comparison" title={title} lede={item.lede} updated={COMPARISON_REVIEW_DATE}>
        <h2>At a glance</h2>
        <p>Prices below are published list prices in their original currencies as checked on {COMPARISON_REVIEW_DATE}. Different billing units, retention policies, taxes and infrastructure costs mean the plans are not equivalent. Check current pricing before deciding.</p>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[35rem] text-left text-sm">
            <caption className="sr-only">{title}: scope, pricing, retention and hosting</caption>
            <thead>
              <tr className="border-b border-border bg-surface">
                <th scope="col" className="p-3">Criterion</th>
                <th scope="col" className="p-3">Telemetry Tracker</th>
                <th scope="col" className="p-3">{item.competitor}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ label, field }) => (
                <tr key={field} className="border-b border-border align-top last:border-b-0">
                  <th scope="row" className="p-3 font-medium">{label}</th>
                  <td className="p-3">{TT_COMPARISON[field]}</td>
                  <td className="p-3">{item[field]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h2>Which should you choose?</h2>
        <p>Choose Telemetry Tracker if you want to connect errors with application events, sessions and releases in a JavaScript or TypeScript project, and value the option of a fixed hosted quota or self-hosting.</p>
        <p>{item.chooseCompetitor}</p>
        <h2>Frequently asked questions</h2>
        {item.faq.map(({ question, answer }) => (
          <section key={question}>
            <h3>{question}</h3>
            <p>{answer}</p>
          </section>
        ))}
        <h2>Sources</h2>
        <ul>
          <li><Link href="/pricing" className="underline">Telemetry Tracker pricing</Link></li>
          <li><Link href="/docs/sdk" className="underline">Telemetry Tracker SDKs</Link></li>
          <li><Link href="/docs/self-hosting" className="underline">Telemetry Tracker self-hosting documentation</Link></li>
          {item.sources.map(({ label, href }) => <li key={href}><a className="underline" href={href}>{label}</a></li>)}
        </ul>
        <GuideRelatedLinks heading="Compare alternatives and deployment options" links={[
          { href: "/sentry-alternative", label: "Sentry alternative" },
          ...Object.entries(COMPARISONS).filter(([key]) => key !== comparison).map(([key, other]) => ({
            href: `/compare/${key}`, label: `Telemetry Tracker vs ${other.competitor}`,
          })),
          { href: "/docs/migrate-from-sentry", label: "Migrate from Sentry" },
          { href: "/self-hosted-error-tracking", label: "Self-hosted error tracking" },
          { href: "/pricing", label: "Telemetry Tracker pricing" },
        ]} />
        <GuideCta />
      </MarketingGuideLayout>
    </>
  );
}
