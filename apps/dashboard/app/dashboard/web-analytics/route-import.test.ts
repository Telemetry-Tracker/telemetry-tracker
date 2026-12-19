import { describe, expect, it } from "vitest";
import { browserAnalyticsRouteValidator } from "./settings-validation";
import { serverCountRouteValidator } from "./server/model";
import { previewRouteImport, type RouteValidator } from "./route-import";
import { settingsMatch } from "./collection-settings";

const validate: RouteValidator = (value) => browserAnalyticsRouteValidator.safeParse(value).success ? undefined : "invalid route";
const serverValidate: RouteValidator = (value) => serverCountRouteValidator.safeParse(value).success ? undefined : "invalid route";
const home = { id: "home", label: "Homepage", category: "Guides" };
const guide = { id: "guides", label: "Guides", category: "Public pages" };

describe("bulk route preview", () => {
  it("parses strict JSON, quoted CSV, and TSV with optional headers", () => {
    for (const input of [
      JSON.stringify([guide]),
      'id,label,category\r\n"guides","Guides","Public pages"',
      "guides\tGuides\tPublic pages",
    ]) {
      expect(previewRouteImport(input, [home], 50, validate)).toEqual({ routes: [guide], errors: [] });
    }
  });

  it("rejects missing data, URLs and arbitrary fields without staging a valid subset", () => {
    for (const value of [
      '[{"id":"guides","label":"Guides","category":"Public pages","url":"https://example.com"}]',
      "guides,,Guides",
      "https://example.com,Example,Site",
      "guides,Guide",
      '"guides,Guide,Guides',
      "id,label,category",
      "guides,Guides,Public pages\nhttps://example.com,Not a route,Guides",
    ]) {
      expect(previewRouteImport(value, [home], 50, validate).errors.length).toBeGreaterThan(0);
      expect(previewRouteImport(value, [home], 50, validate).routes).toEqual([]);
    }
  });

  it("keeps all existing routes and rejects collisions in the paste and the existing list", () => {
    for (const rows of [[guide, guide], [home, guide]]) {
      const result = previewRouteImport(JSON.stringify(rows), [home], 50, validate);
      expect(result.errors[0]).toContain("duplicate route ID");
      expect(result.routes).toEqual([]);
    }
  });

  it.each([[50, validate], [160, serverValidate]] as const)("enforces the %i-route cap before staging", (limit, check) => {
    const current = Array.from({ length: limit - 1 }, (_, index) => ({ ...home, id: `route_${index}` }));
    expect(previewRouteImport(JSON.stringify([guide]), current, limit, check).routes).toEqual([guide]);
    expect(previewRouteImport(JSON.stringify([guide, home]), current, limit, check).errors[0]).toContain(`exceed the ${limit}-route limit`);
    expect(previewRouteImport("x".repeat(64_001), [], limit, check).errors[0]).toContain("64,000");
  });

  it("detects changed enablement, origins, additions and metadata while ignoring stable reorderings", () => {
    const saved = { enabled: true, routes: [home, guide], allowedOrigins: ["https://a.example", "https://b.example"] };
    expect(settingsMatch(saved, { ...saved, allowedOrigins: [...saved.allowedOrigins].reverse(), routes: [...saved.routes].reverse() })).toBe(true);
    expect(settingsMatch(saved, { ...saved, enabled: false })).toBe(false);
    expect(settingsMatch(saved, { ...saved, allowedOrigins: [] })).toBe(false);
    expect(settingsMatch(saved, { ...saved, routes: [home] })).toBe(false);
    expect(settingsMatch(saved, { ...saved, routes: [home, { ...guide, label: "A new label" }] })).toBe(false);
  });
});
