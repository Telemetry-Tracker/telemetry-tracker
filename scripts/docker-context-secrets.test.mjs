import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the shared Docker context excludes root and nested dotenv files", () => {
  const rules = readFileSync(new URL("../.dockerignore", import.meta.url), "utf8")
    .split(/\r?\n/)
    .map((rule) => rule.trim())
    .filter((rule) => rule && !rule.startsWith("#"));

  assert.ok(rules.includes("**/.env"));
  assert.ok(rules.includes("**/.env.*"));
  assert.ok(!rules.some((rule) => rule.startsWith("!") && rule.includes(".env")));
});
