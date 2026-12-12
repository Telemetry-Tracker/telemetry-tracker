import Fastify from "fastify";
import { expect, it, vi } from "vitest";
import { authRoutes } from "./auth.js";
import { hashPasswordResetToken } from "../lib/password-reset-token.js";

const { send, create } = vi.hoisted(() => ({ send: vi.fn(), create: vi.fn() }));

vi.mock("../lib/db.js", () => ({
  prisma: {
    user: { findUnique: async () => ({ id: "synthetic" }) },
    passwordResetToken: { deleteMany: async () => undefined, create },
  },
}));
vi.mock("../lib/email.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../lib/email.js")>(),
  sendTransactionalEmail: send,
}));

it("keeps the recovery credential in the mail channel and stores only its hash", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("TELEMETRY_DASHBOARD_ORIGIN", "https://dashboard.example.invalid");
  const api = Fastify();
  try {
    await api.register(authRoutes);
    const response = await api.inject({
      method: "POST",
      url: "/auth/forgot-password",
      payload: { email: "fixture@example.invalid" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ok: true, message: "If that email exists, a reset link was sent.",
    });
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ suppressDevLog: true }));
    const token = /token=([\da-f]{64})/.exec(send.mock.calls[0][0].html)?.[1];
    expect(token).toBeDefined();
    expect(create).toHaveBeenCalledWith({ data: {
      user_id: "synthetic", token: hashPasswordResetToken(token!), expires_at: expect.any(Date),
    } });
  } finally {
    await api.close();
    vi.unstubAllEnvs();
  }
});
