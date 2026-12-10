import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { AlertRuleEditor } from "./AlertRuleEditor";
import {
  createDefaultAlertRuleDraft,
  draftFromAlertRule,
  type AlertRuleFormDraft,
} from "@/lib/alert-rules";

afterEach(cleanup);

function Harness({
  initial,
  onDraft,
}: {
  initial: AlertRuleFormDraft;
  onDraft: (d: AlertRuleFormDraft) => void;
}) {
  const [draft, setDraft] = useState(initial);
  return (
    <AlertRuleEditor
      mode="create"
      draft={draft}
      onChange={(d) => {
        setDraft(d);
        onDraft(d);
      }}
      destinations={[{ id: "telegram-fixture", label: "Private Telegram", kind: "Telegram", enabled: true }]}
      eventOptions={{ apps: ["First app", "Second app"], events: [{ app: "First app", name: "order_created" }, { app: "Second app", name: "file_saved" }] }}
      pending={false}
      onSubmit={() => {}}
      submitLabel="Create rule"
    />
  );
}

describe("AlertRuleEditor heartbeat conditions", () => {
  it("switches a condition to No events with event name, hours and cooldown", () => {
    const onDraft = vi.fn();
    render(<Harness initial={createDefaultAlertRuleDraft()} onDraft={onDraft} />);

    fireEvent.change(screen.getByLabelText("Condition 1 type"), {
      target: { value: "NO_EVENTS" },
    });
    expect(screen.queryByLabelText("Condition 1 threshold")).toBeNull();
    expect(
      (screen.getByLabelText("Condition 1 window hours") as HTMLInputElement).value
    ).toBe("6");
    expect((screen.getByLabelText("Cooldown minutes") as HTMLInputElement).value).toBe(
      "360"
    );

    fireEvent.change(screen.getByLabelText("Condition 1 event name"), {
      target: { value: "signup_verified" },
    });
    const last = onDraft.mock.calls.at(-1)![0] as AlertRuleFormDraft;
    expect(last.conditions[0]).toMatchObject({
      type: "NO_EVENTS",
      eventName: "signup_verified",
      windowHours: 6,
    });
    expect(screen.getByText(/no recovery/i)).toBeTruthy();
  });

  it("still opens existing ERROR_COUNT rules with their fields", () => {
    const draft = draftFromAlertRule({
      id: "r",
      name: "Spike",
      enabled: true,
      destinationIds: ["project-email"],
      cooldownMinutes: 15,
      createdAt: "",
      updatedAt: "",
      conditions: [
        { type: "ERROR_COUNT", threshold: 7, windowMinutes: 30, environment: null },
      ],
    });
    render(<Harness initial={draft} onDraft={() => {}} />);
    expect(
      (screen.getByLabelText("Condition 1 type") as HTMLSelectElement).value
    ).toBe("ERROR_COUNT");
    expect(
      (screen.getByLabelText("Condition 1 threshold") as HTMLInputElement).value
    ).toBe("7");
  });
});

it("selects an existing app and event and hides the periodic-rule settings", () => {
  const onDraft = vi.fn();
  render(<Harness initial={createDefaultAlertRuleDraft()} onDraft={onDraft} />);
  fireEvent.change(screen.getByLabelText("Condition 1 type"), { target: { value: "EVENT_RECEIVED" } });
  fireEvent.change(screen.getByLabelText("Application"), { target: { value: "Second app" } });
  expect(screen.queryByLabelText("Cooldown minutes")).toBeNull();
  const field = screen.getByLabelText("Existing event");
  const suggestions = document.getElementById(field.getAttribute("list")!);
  expect(suggestions?.querySelector("option")?.value).toBe("file_saved");
  fireEvent.change(field, { target: { value: "file_saved" } });
  fireEvent.change(screen.getByLabelText("Event environment"), { target: { value: "production" } });
  expect(onDraft.mock.calls.at(-1)?.[0]).toMatchObject({
    conditions: [{ type: "EVENT_RECEIVED", app: "Second app", eventName: "file_saved", environment: "production" }],
    destinationIds: [],
  });
});
