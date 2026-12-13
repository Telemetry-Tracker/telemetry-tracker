import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Field, FormFeedback, SettingsInput } from "./settings-ui";

import { useFormSubmission } from "./use-form-submission";

afterEach(cleanup);

it("labels the control and associates persistent help and validation errors", () => {
  render(<Field label="Project name" required hint="For example, Storefront." error="Enter a project name.">
    <SettingsInput />
  </Field>);
  const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Project name" });
  expect(input.required).toBe(true);
  expect(input.getAttribute("aria-invalid")).toBe("true");
  const descriptions = input.getAttribute("aria-describedby")?.split(" ").map((id) => document.getElementById(id)?.textContent);
  expect(descriptions).toEqual(["For example, Storefront.", "Enter a project name."]);
});

it("announces failed and successful submissions with different live roles", () => {
  const view = render(<FormFeedback feedback={{ kind: "error", message: "Project limit reached." }} />);
  expect(screen.getByRole("alert").textContent).toBe("Project limit reached.");
  view.rerender(<FormFeedback feedback={{ kind: "success", message: "Project created." }} />);
  expect(screen.getByRole("status").textContent).toBe("Project created.");
});

it("coalesces repeated submits while the action is pending and allows a retry", async () => {
  const { result } = renderHook(useFormSubmission);
  let finish: (value: { kind: "error"; message: string }) => void = () => {};
  const request = vi.fn(() => new Promise<{ kind: "error"; message: string }>((resolve) => { finish = resolve; }));
  act(() => {
    void result.current.submit(request);
    void result.current.submit(request);
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(result.current.pending).toBe(true);
  await act(async () => finish({ kind: "error", message: "Retry the request." }));
  expect(result.current.feedback?.message).toBe("Retry the request.");
  await act(async () => result.current.submit(async () => ({ kind: "success", message: "Saved." })));
  expect(result.current.feedback?.message).toBe("Saved.");
});
