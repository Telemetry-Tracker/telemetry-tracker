import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { AlertRuleEditor } from "./AlertRuleEditor";
import {
  createDefaultAlertRuleDraft,
  draftFromAlertRule,
  validateAlertRuleDraft,
  type AlertRuleFormDraft,
} from "@/lib/alert-rules";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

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
      eventOptions={{
        apps: ["First app", "Second app"],
        events: [
          { app: "First app", name: "order_created" },
          { app: "First app", name: "order_completed" },
          { app: "Second app", name: "file_saved" },
        ],
      }}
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

it("searches and saves multiple exact app/event pairs and notification channels", () => {
  const onDraft = vi.fn();
  render(<Harness initial={createDefaultAlertRuleDraft()} onDraft={onDraft} />);
  fireEvent.change(screen.getByLabelText("Rule name"), { target: { value: "New activity" } });
  fireEvent.change(screen.getByLabelText("Condition 1 type"), { target: { value: "EVENT_RECEIVED" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "First app" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Second app" }));
  expect(screen.queryByLabelText("Cooldown minutes")).toBeNull();

  const first = screen.getByRole("group", { name: /Events for First app/ });
  const second = screen.getByRole("group", { name: /Events for Second app/ });
  expect(within(first).queryByRole("checkbox", { name: "file_saved" })).toBeNull();
  fireEvent.click(within(first).getByRole("checkbox", { name: "order_created" }));
  fireEvent.change(within(first).getByRole("searchbox"), { target: { value: "COMPLETED" } });
  expect(within(first).queryByRole("checkbox", { name: "order_created" })).toBeNull();
  fireEvent.click(within(first).getByRole("checkbox", { name: "order_completed" }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Private Telegram/ }));
  fireEvent.click(screen.getByLabelText("Project alert email"));
  const submit = screen.getByRole<HTMLButtonElement>("button", { name: "Create rule" });
  expect(submit.disabled).toBe(true);
  fireEvent.click(within(second).getByRole("checkbox", { name: "file_saved" }));
  expect(submit.disabled).toBe(false);

  expect(validateAlertRuleDraft(onDraft.mock.lastCall![0])).toMatchObject({
    ok: true,
    payload: {
      conditions: [{
        type: "EVENT_RECEIVED",
        pairs: [
          { app: "First app", eventName: "order_created" },
          { app: "First app", eventName: "order_completed" },
          { app: "Second app", eventName: "file_saved" },
        ],
        environment: null,
      }],
      destinationIds: ["telegram-fixture", "project-email"],
    },
  });
});

it("retains a saved legacy pair outside the recent event catalog", () => {
  const draft = draftFromAlertRule({
    id: "r",
    name: "Legacy",
    enabled: true,
    destinationIds: ["project-email"],
    cooldownMinutes: 15,
    createdAt: "",
    updatedAt: "",
    conditions: [{ type: "EVENT_RECEIVED", app: "Old app", eventName: "old_event", environment: "production" }],
  });
  render(<Harness initial={draft} onDraft={() => {}} />);
  expect(screen.getByRole<HTMLInputElement>("checkbox", { name: "Old app" }).checked).toBe(true);
  expect(screen.getByRole<HTMLInputElement>("checkbox", { name: "old_event" }).checked).toBe(true);
  expect(validateAlertRuleDraft(draft)).toMatchObject({
    ok: true,
    payload: {
      conditions: [{
        type: "EVENT_RECEIVED",
        pairs: [{ app: "Old app", eventName: "old_event" }],
        environment: "production",
      }],
    },
  });
});

it("retains the producer receipt requirement when editing a saved event rule", () => {
  const draft = draftFromAlertRule({
    id: "r", name: "Confirmed payment", enabled: true, destinationIds: ["project-email"],
    cooldownMinutes: 15, createdAt: "", updatedAt: "",
    conditions: [{ type: "EVENT_RECEIVED", app: "First app", eventName: "order_completed",
      environment: "production", requiresReceipt: true }],
  });
  const changed = vi.fn();
  render(<Harness initial={draft} onDraft={changed} />);
  expect(screen.getByRole<HTMLInputElement>("checkbox", { name: /Require a notification receipt/ }).checked).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Rule name" }), { target: { value: "Paid order" } });
  expect(validateAlertRuleDraft(changed.mock.lastCall?.[0])).toMatchObject({
    ok: true, payload: { conditions: [{ type: "EVENT_RECEIVED", requiresReceipt: true }] },
  });
});
