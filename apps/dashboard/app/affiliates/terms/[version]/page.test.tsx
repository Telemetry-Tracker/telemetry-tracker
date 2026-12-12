import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AFFILIATE_TERMS_VERSION, PREVIOUS_AFFILIATE_TERMS_VERSION } from "@/lib/affiliate-program";
import AffiliateTermsEditionPage from "./page";

vi.mock("@/lib/dashboard-project", () => ({ getDashboardSessionId: vi.fn() }));
vi.mock("@/app/components/marketing/nav", () => ({ Nav: () => null }));
vi.mock("@/app/components/marketing/footer", () => ({ Footer: () => null }));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_AFFILIATES_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_AFFILIATE_PROGRAM_PUBLIC", "true");
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const edition = (version: string) => AffiliateTermsEditionPage({ params: Promise.resolve({ version }) });

it("preserves the prior edition and displays the revised legal terms only on their own version URL", async () => {
  const prior = render(await edition(PREVIOUS_AFFILIATE_TERMS_VERSION));
  expect(screen.getByText(/version 2026-10-06/)).toBeTruthy();
  expect(screen.getByText(/Joining requires our approval/)).toBeTruthy();
  expect(screen.queryByText("EUR 500")).toBeNull();
  prior.unmount();

  render(await edition(AFFILIATE_TERMS_VERSION));
  expect(screen.getByText("EUR 500")).toBeTruthy();
  expect(screen.getByText(/indemnification amounts, defence costs, and legal fees or expenses/)).toBeTruthy();
  expect(screen.getByText(/competent courts in Koper/)).toBeTruthy();
  expect(screen.getByText(/30 days[\s\S]*notice[\s\S]*email[\s\S]*only to activity/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "October 6, 2026 terms" }).getAttribute("href"))
    .toBe("/affiliates/terms/2026-10-06");
});

it("returns not found for an unknown edition", async () => {
  await expect(edition("missing")).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
});
