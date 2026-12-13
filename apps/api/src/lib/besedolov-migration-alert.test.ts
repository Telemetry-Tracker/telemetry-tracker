import { afterEach, describe, expect, it, vi } from "vitest";
import { BESEDOLOV_MIGRATION_BACKOFFICE, besedolovMigrationAlert } from "./besedolov-migration-alert.js";
import { enqueueInstantEventAlerts } from "./event-alerts.js";
import { buildTelegramSendMessageBody } from "./alert-webhook-channel-payload.js";

const project = "private-ops";
const receipt = "a".repeat(64);
const trigger = {
  app: "Besedolov",
  name: "besedolov_migration_failures",
  environment: "production",
  platform: "server",
  properties: {
    schema_version: 1, failures: 1, settled_attempts: 4, window_minutes: 15,
    reasons: { timeout: 1, "private@example.test": 1 },
    href: "https://not-allowed.test", refreshToken: "do-not-export",
  },
};
afterEach(() => vi.unstubAllEnvs());

describe("Besedolov operational messages", () => {
  it("uses only bounded aggregate fields and emits a clickable fixed link without dashboard environment config", () => {
    vi.stubEnv("BESEDOLOV_MIGRATION_ALERT_PROJECT_ID", project);
    vi.stubEnv("TELEMETRY_DASHBOARD_ORIGIN", "");
    const alert = besedolovMigrationAlert(project, trigger, receipt)!;
    expect(alert).toEqual({
      body: "Neuspešni prenosi: 1 od 4 v zadnjih 15 min.\nRazlog: 1 × nova stran prenosa v 15 minutah ni potrdila.",
      href: BESEDOLOV_MIGRATION_BACKOFFICE,
    });
    const telegram = JSON.parse(buildTelegramSendMessageBody({
      ...alert, projectId: project, rule: "ALERT_RULE", deliveryId: "test",
      title: "Besedolov · Napake pri migraciji", dedupeKey: "test",
    }, { chatId: "123" }));
    expect(telegram.text).toContain(`<a href="${BESEDOLOV_MIGRATION_BACKOFFICE}">Odpri migracijo v Backofficeu</a>`);
    expect(telegram.text).not.toMatch(/private@example|not-allowed|do-not-export/);
  });

  it("does not grant special handling to other projects, untrusted platforms, or unrelated events", () => {
    vi.stubEnv("BESEDOLOV_MIGRATION_ALERT_PROJECT_ID", project);
    expect(besedolovMigrationAlert("other", trigger, receipt)).toBeUndefined();
    expect(besedolovMigrationAlert(project, { ...trigger, platform: "web" }, receipt)).toBeUndefined();
    expect(besedolovMigrationAlert(project, { ...trigger, name: "checkout_started" }, receipt)).toBeUndefined();
    expect(besedolovMigrationAlert(project, trigger, "no-receipt")).toBeUndefined();
    vi.stubEnv("BESEDOLOV_MIGRATION_ALERT_PROJECT_ID", "");
    expect(besedolovMigrationAlert(project, trigger, receipt)).toBeUndefined();
  });

  it("stores the summary and absolute link on the queued alert", async () => {
    vi.stubEnv("BESEDOLOV_MIGRATION_ALERT_PROJECT_ID", project);
    const store = vi.fn(async () => []);
    await enqueueInstantEventAlerts({ alertEvent: { createManyAndReturn: store } } as never,
      project, "event", trigger, receipt, [{ id: "destination", label: "Migracija", requiresReceipt: true }]);
    expect(store).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ href: BESEDOLOV_MIGRATION_BACKOFFICE,
        body: expect.stringContaining("15 minutah ni potrdila") })],
    }));
  });

  it("uses allowlisted domain paths and rejects unbounded or inconsistent counts", () => {
    vi.stubEnv("BESEDOLOV_MIGRATION_ALERT_PROJECT_ID", project);
    expect(besedolovMigrationAlert(project, {
      ...trigger,
      name: "besedolov_migration_redirect_loop",
      properties: { schema_version: 1, hostname: "private.test", routes: ["/prenos-seje", "/auth?private", "/"] },
    }, receipt)?.body).toMatch(/Poti: \/, \/prenos-seje$/);
    expect(besedolovMigrationAlert(project, {
      ...trigger, properties: { ...trigger.properties, failures: 50, settled_attempts: 4 },
    }, receipt)).toBeUndefined();
  });
});
