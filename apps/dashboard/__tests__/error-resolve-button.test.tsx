import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ErrorResolveButton } from "@/app/dashboard/errors/ErrorResolveButton";

const refreshMock = vi.hoisted(() => vi.fn());
const setErrorResolvedMock = vi.hoisted(() => vi.fn());
const toastErrorMock = vi.hoisted(() => vi.fn());
const capsState = vi.hoisted(() => ({ canResolveErrors: true }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

vi.mock("@/app/dashboard/actions", () => ({
  setErrorResolvedAction: setErrorResolvedMock,
}));

vi.mock("sonner", () => ({
  toast: { error: toastErrorMock },
}));

vi.mock("@/app/components/dashboard/DashboardCapabilitiesContext", () => ({
  useDashboardCapabilities: () => ({ canResolveErrors: capsState.canResolveErrors }),
}));

afterEach(() => {
  cleanup();
  refreshMock.mockReset();
  setErrorResolvedMock.mockReset();
  toastErrorMock.mockReset();
  capsState.canResolveErrors = true;
});

describe("ErrorResolveButton", () => {
  it("exposes aria-busy and screen-reader status text while pending", async () => {
    let finish!: (value: { ok: true }) => void;
    setErrorResolvedMock.mockReturnValue(
      new Promise<{ ok: true }>((resolve) => {
        finish = resolve;
      })
    );

    render(<ErrorResolveButton errorGroupId="err-1" resolved={false} />);

    const idleBtn = screen.getByRole("button", { name: "Mark as resolved" });
    expect(idleBtn.getAttribute("aria-busy")).toBeNull();
    expect(idleBtn.hasAttribute("disabled")).toBe(false);

    fireEvent.click(idleBtn);

    const pendingBtn = await screen.findByRole("button", { name: "Updating status…" });
    expect(pendingBtn.getAttribute("aria-busy")).toBe("true");
    expect(pendingBtn.hasAttribute("disabled")).toBe(true);
    expect(pendingBtn.textContent).toContain("…");
    expect(setErrorResolvedMock).toHaveBeenCalledWith("err-1", true);

    await act(async () => {
      finish({ ok: true });
    });

    const doneBtn = screen.getByRole("button", { name: "Mark as resolved" });
    expect(doneBtn.getAttribute("aria-busy")).toBeNull();
    expect(doneBtn.hasAttribute("disabled")).toBe(false);
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("renders 'Mark as open' when resolved and shows error toast when mutation fails", async () => {
    setErrorResolvedMock.mockResolvedValue({ ok: false, error: "Permission denied" });

    render(<ErrorResolveButton errorGroupId="err-2" resolved={true} />);

    const btn = screen.getByRole("button", { name: "Mark as open" });
    await act(async () => {
      fireEvent.click(btn);
    });

    expect(setErrorResolvedMock).toHaveBeenCalledWith("err-2", false);
    expect(toastErrorMock).toHaveBeenCalledWith("Permission denied");
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("returns null when the user lacks canResolveErrors capability", () => {
    capsState.canResolveErrors = false;
    const { container } = render(<ErrorResolveButton errorGroupId="err-3" resolved={false} />);
    expect(container.firstChild).toBeNull();
  });
});
