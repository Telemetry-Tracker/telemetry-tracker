import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocsCodeBlock } from "./DocsCodeBlock";

const CODE = "const answer = 42;";

function renderBlock() {
  render(<DocsCodeBlock language="ts">{CODE}</DocsCodeBlock>);
}

function liveRegion(): HTMLElement {
  const region = document.querySelector('[aria-live="polite"]');
  expect(region).toBeTruthy();
  return region as HTMLElement;
}

describe("DocsCodeBlock copy announcement", () => {
  const writeText = vi.fn();

  beforeEach(() => {
    writeText.mockReset();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("keeps the live region empty before anything is copied", () => {
    writeText.mockResolvedValue(undefined);
    renderBlock();

    expect(liveRegion().textContent).toBe("");
    expect(screen.getByRole("button", { name: "Copy code" }).textContent).toBe("Copy");
  });

  it("announces Copied only after a successful clipboard write", async () => {
    writeText.mockResolvedValue(undefined);
    renderBlock();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    });

    expect(writeText).toHaveBeenCalledWith(CODE);
    expect(liveRegion().textContent).toBe("Copied");
  });

  it("stays silent when the clipboard write fails", async () => {
    writeText.mockRejectedValue(new Error("clipboard unavailable"));
    renderBlock();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    });

    expect(writeText).toHaveBeenCalledWith(CODE);
    expect(liveRegion().textContent).toBe("");
    expect(screen.getByRole("button", { name: "Copy code" }).textContent).toBe("Copy");
  });
});
