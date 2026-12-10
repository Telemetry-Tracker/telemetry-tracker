import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { enrollAffiliate } from "@/app/affiliates/actions";
import { AFFILIATE_TERMS_VERSION } from "@/lib/affiliate-program";
import { AffiliateEnrollment } from "./AffiliateEnrollment";

vi.mock("@/app/affiliates/actions", () => ({ enrollAffiliate: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("links to and submits the same edition after the user checks the box", async () => {
  vi.mocked(enrollAffiliate).mockResolvedValue({ ok: true, code: "ref-example" });
  render(<AffiliateEnrollment termsVersion={AFFILIATE_TERMS_VERSION} affiliate={null} />);
  const button = screen.getByRole("button", { name: "Get my affiliate link" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(screen.getByRole("link", { name: /Affiliate Program Terms/ }).getAttribute("href"))
    .toBe(`/affiliates/terms/${AFFILIATE_TERMS_VERSION}`);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(button);
  expect(await screen.findByDisplayValue("https://telemetry-tracker.com/?ref=ref-example")).toBeTruthy();
  expect(enrollAffiliate).toHaveBeenCalledWith({ accepted: true, termsVersion: AFFILIATE_TERMS_VERSION });
});

it("shows a returning affiliate their existing link without recording another acceptance", () => {
  render(<AffiliateEnrollment termsVersion={AFFILIATE_TERMS_VERSION} affiliate={{ code: "ref-existing", state: "active" }} />);
  expect(screen.getByDisplayValue("https://telemetry-tracker.com/?ref=ref-existing")).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(enrollAffiliate).not.toHaveBeenCalled();
});
