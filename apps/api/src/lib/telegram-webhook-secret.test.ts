import { afterEach, describe, expect, it, vi } from "vitest";
import { createProjectWebhook, sendTestWebhook } from "./alert-webhook-dispatch.js";
import { openTelegramUrl, redactTelegramSecret } from "./telegram-webhook-secret.js";

const token = "123456789:Fake_Token-Secret";
const url = `https://api.telegram.org/bot${token}/sendMessage`;

afterEach(() => vi.unstubAllEnvs());

describe("Telegram destination secrets", () => {
  it("fails closed without key; encrypts in storage, masks API response and discards error payloads", async () => {
    const saved = vi.fn(async ({ data }) => ({ ...data, created_at: new Date(), updated_at: new Date() }));
    const db = {
      $transaction: async (cb: (tx: unknown) => unknown) => cb({ projectWebhook: { count: async () => 0, create: saved } }),
    };
    vi.stubEnv("TELEGRAM_WEBHOOK_ENCRYPTION_KEY", "");
    const input = { url, provider: "TELEGRAM", config: { chatId: "123" } };
    expect((await createProjectWebhook(db as never, "project", input)).ok).toBe(false);
    expect(saved).not.toHaveBeenCalled();
    vi.stubEnv("TELEGRAM_WEBHOOK_ENCRYPTION_KEY", "a".repeat(64));
    const result = await createProjectWebhook(db as never, "project", input);
    expect(result).toMatchObject({ ok: true, webhook: { urlMasked: "https://api.telegram.org/***" } });
    expect(JSON.stringify(result)).not.toContain(token);
    const row = saved.mock.calls[0]![0].data;
    expect(row.url).toMatch(/^telegram:v1:/);
    expect(row.url).not.toContain(token);
    expect(openTelegramUrl(row.url)).toBe(url);
    const history = vi.fn(async () => ({ count: 1 }));
    const response = await sendTestWebhook({
      projectWebhook: { findFirst: async () => row },
      alertWebhookDelivery: { create: async () => ({}), update: history },
    } as never, "project", row.id, {
      sendImpl: async (options) => {
        expect(options.url).toBe(url);
        throw new Error(`provider returned ${token} and ${url}`);
      },
    });
    expect(response.ok).toBe(false);
    expect(JSON.stringify(response)).not.toContain(token);
    expect(JSON.stringify(history.mock.calls)).not.toContain(token);
    vi.stubEnv("TELEGRAM_WEBHOOK_ENCRYPTION_KEY", "b".repeat(64));
    expect(() => openTelegramUrl(row.url)).toThrow("Telegram destination secret could not be decrypted");
  });
  it("redacts raw and URL-encoded credentials", () => {
    expect(redactTelegramSecret(url)).toBe("https://api.telegram.org/bot[redacted]/sendMessage");
    expect(redactTelegramSecret(url.replace(token, token.replaceAll(":", "%3A")))).not.toContain("Fake_Token");
  });
});
