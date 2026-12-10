// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AFFILIATE_TERMS_VERSION, PREVIOUS_AFFILIATE_TERMS_VERSION } from "@/lib/affiliate-program";
import { dashboardApiFetchFromCookies } from "@/lib/dashboard-api";
import { enrollAffiliate } from "./actions";

vi.mock("@/lib/dashboard-api", () => ({ dashboardApiFetchFromCookies: vi.fn() }));

const api = vi.mocked(dashboardApiFetchFromCookies);

describe("affiliate enrollment action", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_AFFILIATES_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_AFFILIATE_PROGRAM_PUBLIC", "true");
    api.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("sends the accepted edition without replacing it", async () => {
    api.mockResolvedValue(Response.json({ code: "ref-example" }, { status: 201 }));
    const acceptance = { accepted: true, termsVersion: AFFILIATE_TERMS_VERSION };
    expect(await enrollAffiliate(acceptance)).toEqual({ ok: true, code: "ref-example" });
    expect(api).toHaveBeenCalledWith(
      "/api/affiliate-enrollment",
      expect.objectContaining({ method: "POST", body: JSON.stringify(acceptance) }),
      { omitOrganizationHeader: true, omitProjectHeader: true }
    );
  });

  it("rejects stale and unchecked forms without posting", async () => {
    expect(await enrollAffiliate({ accepted: true, termsVersion: PREVIOUS_AFFILIATE_TERMS_VERSION }))
      .toMatchObject({ ok: false, error: expect.stringContaining("Reload") });
    expect(await enrollAffiliate({ accepted: false, termsVersion: AFFILIATE_TERMS_VERSION }))
      .toMatchObject({ ok: false });
    expect(api).not.toHaveBeenCalled();
  });

  it("passes through the API conflict during a mixed-version deployment", async () => {
    api.mockResolvedValue(Response.json({ error: "Reload and review the current terms." }, { status: 409 }));
    expect(await enrollAffiliate({ accepted: true, termsVersion: AFFILIATE_TERMS_VERSION }))
      .toEqual({ ok: false, error: "Reload and review the current terms." });
  });
});
