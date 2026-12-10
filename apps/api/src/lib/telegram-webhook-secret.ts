import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const PREFIX = "telegram:v1:";
const AAD = Buffer.from("TelemetryTracker:ProjectWebhook:Telegram:v1");

function telegramKey(): Buffer {
  const raw = process.env.TELEGRAM_WEBHOOK_ENCRYPTION_KEY ?? "";
  if (!/^[a-f0-9]{64}$/i.test(raw)) throw new Error("Telegram encryption key is not configured");
  return Buffer.from(raw, "hex");
}

export function isEncryptedTelegramUrl(value: string) {
  return value.startsWith(PREFIX);
}

export function sealTelegramUrl(url: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", telegramKey(), iv);
  cipher.setAAD(AAD);
  const encrypted = Buffer.concat([cipher.update(url, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function openTelegramUrl(value: string): string {
  if (!isEncryptedTelegramUrl(value)) throw new Error("Telegram destination must be re-saved");
  try {
    const bytes = Buffer.from(value.slice(PREFIX.length), "base64url");
    const decipher = createDecipheriv("aes-256-gcm", telegramKey(), bytes.subarray(0, 12));
    decipher.setAAD(AAD);
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Telegram destination secret could not be decrypted");
  }
}

export function redactTelegramSecret(text: string): string {
  return text.replace(/\bbot\d+(?::|%3a)[a-z0-9_-]+/gi, "bot[redacted]")
    .replace(/\btelegram:v1:[a-z0-9_-]+/gi, "telegram:[redacted]");
}
