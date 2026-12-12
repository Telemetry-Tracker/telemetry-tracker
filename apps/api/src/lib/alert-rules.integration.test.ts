import { describe, expect, it } from "vitest";
import { createAlertRule, MAX_ALERT_RULES } from "./alert-rules.js";
import { prisma } from "./db.js";

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("concurrent custom alert rule creation", () => {
  it("admits one rule per project at the cap and rejects the remaining requests with 409", async () => {
    const organizations = await Promise.all(["a", "b"].map((name) =>
      prisma.organization.create({ data: { name: `Synthetic rule quota ${name}` } })
    ));
    const conditions = [{ type: "EVENT_RECEIVED", app: "fixture", eventName: "check", environment: "production" }];
    try {
      const fixtures = await Promise.all(organizations.map(async ({ id }) => {
        const project = await prisma.project.create({ data: { organization_id: id, slug: "rule-quota", name: "Synthetic" } });
        const webhook = await prisma.projectWebhook.create({
          data: { project_id: project.id, url: "https://synthetic.example.invalid/rule" },
        });
        const destinationIds = [webhook.id];
        await prisma.alertRule.createMany({
          data: Array.from({ length: MAX_ALERT_RULES - 1 }, (_, index) => ({
            project_id: project.id, source: "CUSTOM", name: `Fixture ${index}`,
            conditions, destination_ids: destinationIds,
          })),
        });
        return { project, destinationIds };
      }));
      const outcomes = await Promise.all(fixtures.map(({ project, destinationIds }) =>
        Promise.all(Array.from({ length: 5 }, () =>
          createAlertRule(prisma, project.id, { name: "Concurrent rule", conditions, destinationIds })
        ))
      ));
      for (const [index, results] of outcomes.entries()) {
        expect(results.map((result) => result.ok ? 201 : result.status).sort()).toEqual([201, 409, 409, 409, 409]);
        expect(await prisma.alertRule.count({
          where: { project_id: fixtures[index].project.id, source: "CUSTOM", deleted_at: null },
        })).toBe(MAX_ALERT_RULES);
      }
    } finally {
      await prisma.organization.deleteMany({ where: { id: { in: organizations.map(({ id }) => id) } } });
    }
  });
});
