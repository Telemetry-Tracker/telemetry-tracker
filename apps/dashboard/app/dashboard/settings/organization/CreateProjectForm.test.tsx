import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createProjectAction } from "@/app/dashboard/actions";
import { CreateProjectForm } from "./CreateProjectForm";

vi.mock("@/app/dashboard/actions", () => ({ createProjectAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
afterEach(cleanup);

it("previews the normalized slug and keeps both fields when the slug is taken", async () => {
  vi.mocked(createProjectAction).mockResolvedValue({
    ok: false, field: "slug", error: "This slug is already in use. Choose another slug.",
  });
  render(<CreateProjectForm organizationId="organization" onboarding={false} />);
  const name = screen.getByRole<HTMLInputElement>("textbox", { name: "Project name" });
  const slug = screen.getByRole<HTMLInputElement>("textbox", { name: "Slug" });
  fireEvent.change(name, { target: { value: "Sample project" } });
  fireEvent.change(slug, { target: { value: "Sample Slug!" } });
  expect(screen.getByText("Will be saved as sample-slug.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Create project" }));
  expect((await screen.findByRole("alert")).textContent).toContain("slug is already in use");
  expect(name.value).toBe("Sample project");
  expect(slug.value).toBe("Sample Slug!");
  expect(slug.getAttribute("aria-invalid")).toBe("true");
});
