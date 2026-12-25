import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);

describe("CommonJS entry", () => {
  it("loads the package with require()", () => {
    const mod = require("@telemetry-tracker/node");

    expect(typeof mod.init).toBe("function");
    expect(typeof mod.flush).toBe("function");
  });
});
