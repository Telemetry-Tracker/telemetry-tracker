import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sitemap from "@/app/sitemap";
import { GET as llms } from "@/app/llms.txt/route";
import { COMPARISONS } from "@/lib/product-comparisons";
import { LLM_SEO_PATHS } from "@/lib/public-seo-paths";
import { PRODUCT_DESCRIPTION } from "@/lib/product-positioning";
import { marketingJsonLd } from "@/lib/marketing-json-ld";
import { footerColumns } from "@/app/components/marketing/footer";
import GlitchTip, { generateMetadata as glitchtipMetadata } from "./glitchtip/page";
import Bugsink, { generateMetadata as bugsinkMetadata } from "./bugsink/page";
import PostHog, { generateMetadata as posthogMetadata } from "./posthog/page";

vi.mock("@/app/components/marketing/nav", () => ({ Nav: () => null }));
vi.mock("@/app/components/marketing/footer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/components/marketing/footer")>();
  return { ...actual, Footer: () => null };
});
vi.mock("@/app/components/marketing/guides/GuideCta", () => ({ GuideCta: () => null }));

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://telemetry-tracker.com"));
afterEach(() => vi.unstubAllEnvs());

describe("public comparisons", () => {
  const pages = [
    { key: "glitchtip", Page: GlitchTip, metadata: glitchtipMetadata },
    { key: "bugsink", Page: Bugsink, metadata: bugsinkMetadata },
    { key: "posthog", Page: PostHog, metadata: posthogMetadata },
  ] as const;
  it.each(pages)("$key: renders indexable metadata, accessible table, sources and equivalent FAQ schema", ({ key, Page, metadata }) => {
    const item = COMPARISONS[key];
    const url = `https://telemetry-tracker.com/compare/${key}`;
    expect(metadata().alternates?.canonical).toBe(url);
    expect(metadata().title).toEqual({ absolute: `Telemetry Tracker vs ${item.competitor}` });
    expect(metadata().robots).toBeUndefined();
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(Page()), "text/html");
    expect(doc.querySelectorAll("h1")).toHaveLength(1);
    expect(doc.querySelectorAll('th[scope="row"]')).toHaveLength(7);
    expect(doc.querySelector("caption")?.textContent).toContain(item.competitor);
    expect(doc.body.textContent).toContain("no overage bill");
    expect(doc.body.textContent).toContain("not equivalent");
    for (const source of item.sources) {
      expect(doc.querySelector(`a[href="${source.href}"]`)?.textContent).toBe(source.label);
    }
    const schema = Array.from(doc.querySelectorAll('script[type="application/ld+json"]')).map((script) => JSON.parse(script.textContent ?? ""));
    expect(schema.map((entry) => entry["@type"])).toEqual(["WebPage", "BreadcrumbList", "FAQPage"]);
    expect(schema[0].url).toBe(url);
    expect(schema[1].itemListElement[1].item).toBe(url);
    for (const entry of schema[2].mainEntity) {
      expect(doc.body.textContent).toContain(entry.name);
      expect(doc.body.textContent).toContain(entry.acceptedAnswer.text);
    }
  });

  it("includes the exact comparison paths in sitemap, llms and navigation", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://telemetry-tracker.com");
    const llmsText = await llms().text();
    const links = footerColumns(false).flatMap((column) => column.links.map((link) => link.href));
    for (const { key } of pages) {
      const path = `/compare/${key}`;
      expect(sitemap().find(({ url }) => url.endsWith(path))?.lastModified).toEqual(new Date("2026-12-29T00:00:00Z"));
      expect(llmsText.split("\n")).toContain(`- https://telemetry-tracker.com${path}`);
      expect(links).toContain(path);
    }
  });

  it("lists all curated product and documentation URLs exactly once and preserves training policy", async () => {
    const response = llms();
    const body = await response.text();
    const lines = body.split("\n");
    expect(response.headers.get("Content-Type")).toContain("text/plain");
    for (const path of LLM_SEO_PATHS) {
      expect(lines.filter((line) => line === `- https://telemetry-tracker.com${path || "/"}`)).toHaveLength(1);
    }
    expect(lines).not.toContain("- https://telemetry-tracker.com/dashboard");
    expect(body).toContain("Not for model training");
    expect(body).toContain("source-built Docker Compose");
    expect(body).toContain(PRODUCT_DESCRIPTION);
    expect(JSON.stringify(marketingJsonLd())).toContain(PRODUCT_DESCRIPTION);
  });
});
