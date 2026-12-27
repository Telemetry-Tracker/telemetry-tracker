#!/usr/bin/env node
/**
 * Packed-package consumer checks for @telemetry-tracker/node.
 *
 * Packs @telemetry-tracker/core and @telemetry-tracker/node into tarballs,
 * installs the tarballs into a scratch consumer project, and runs:
 *   - ESM: `import { init, flush } from "@telemetry-tracker/node"`.
 *   - CommonJS: `require("@telemetry-tracker/node")`. On Node versions where
 *     require(esm) is enabled (>=20.19.0 or >=22.12.0, unless
 *     --no-experimental-require-module is used) it must return the SDK exports.
 *     Otherwise it must fail with ERR_REQUIRE_ESM.
 *   - CommonJS async fallback: `await import("@telemetry-tracker/node")` from a
 *     .cjs file must work on every supported Node version (Node 18+).
 *   - Types: `tsc --noEmit` with module/moduleResolution NodeNext must resolve
 *     the package's exported types and the TypeScript build must pass.
 *
 * Usage:
 *   node scripts/test-sdk-consumer.mjs [--no-require-esm]
 * --no-require-esm starts child Node processes with the Node flag that
 * disables require(esm) (--no-experimental-require-module or --no-require-module)
 * to exercise the ERR_REQUIRE_ESM fallback on newer Node.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const noRequireEsm = process.argv.includes("--no-require-esm");

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

function run(cmd, args, options = {}) {
  const { allowError = false, ...spawnOptions } = options;
  const result = spawnSync(cmd, args, {
    encoding: "utf8",
    env: { ...process.env },
    ...spawnOptions,
  });
  if (result.error) {
    if (allowError) {
      return { status: null, stdout: "", stderr: result.error.message };
    }
    fail(`could not run ${cmd}: ${result.error.message}`);
  }
  return result;
}

let pnpmCmd = "pnpm";
if (run("pnpm", ["--version"], { allowError: true }).status !== 0) {
  if (run("corepack", ["--version"], { allowError: true }).status === 0) {
    pnpmCmd = "corepack pnpm";
  } else {
    fail("pnpm (or corepack) is required to pack the SDK packages");
  }
}

function runPnpm(args, options = {}) {
  const [cmd, ...prefix] = pnpmCmd.split(" ");
  return run(cmd, [...prefix, ...args], options);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

const workDir = mkdtempSync(join(tmpdir(), "tt-sdk-consumer-"));
const packageDirs = ["packages/telemetry-core", "packages/telemetry-node"];
const tarballs = [];

function cleanup() {
  for (const dir of packageDirs) {
    const pkg = readJson(join(repoRoot, dir, "package.json"));
    const name = `${pkg.name.replace(/^@/, "").replace(/\//g, "-")}-${pkg.version}.tgz`;
    rmSync(join(repoRoot, dir, name), { force: true });
  }
  rmSync(workDir, { recursive: true, force: true });
}

try {
  for (const dir of packageDirs) {
    const pkgDir = join(repoRoot, dir);
    const pkg = readJson(join(pkgDir, "package.json"));
    if (!existsSync(join(pkgDir, "dist", "index.js"))) {
      fail(`${pkg.name} has no dist/index.js; build the SDK packages first`);
    }
    const packed = runPnpm(["pack"], { cwd: pkgDir });
    if (packed.status !== 0) {
      fail(`pnpm pack failed for ${pkg.name}: ${packed.stderr || packed.stdout}`);
    }
    const tgzName = `${pkg.name.replace(/^@/, "").replace(/\//g, "-")}-${pkg.version}.tgz`;
    const tgzPath = join(pkgDir, tgzName);
    if (!existsSync(tgzPath)) {
      fail(`expected tarball ${tgzName} was not created for ${pkg.name}`);
    }
    const outPath = join(workDir, tgzName);
    run("mv", [tgzPath, outPath]);
    tarballs.push({ name: pkg.name, path: outPath, tgzName });
  }

  if (tarballs.length !== 2) {
    fail(`expected 2 tarballs, got ${tarballs.length}`);
  }

  const consumerDir = join(workDir, "consumer");
  run("mkdir", ["-p", consumerDir]);
  writeFileSync(
    join(consumerDir, "package.json"),
    JSON.stringify({ name: "tt-sdk-consumer", private: true, type: "module" }, null, 2) + "\n"
  );
  const install = run(
    "npm",
    [
      "install",
      "--no-audit",
      "--no-fund",
      "--ignore-scripts",
      ...tarballs.map((t) => t.path),
    ],
    { cwd: consumerDir }
  );
  if (install.status !== 0) {
    fail(`npm install of packed tarballs failed: ${install.stderr || install.stdout}`);
  }

  const installedPkgPath = join(
    consumerDir,
    "node_modules",
    "@telemetry-tracker",
    "node",
    "package.json"
  );
  if (!existsSync(installedPkgPath)) {
    fail("@telemetry-tracker/node was not installed from the tarball");
  }
  const installed = readJson(installedPkgPath);
  const rootExport = installed.exports && installed.exports["."];
  if (
    !rootExport ||
    rootExport.import !== "./dist/index.js" ||
    rootExport.default !== "./dist/index.js" ||
    rootExport.types !== "./dist/index.d.ts"
  ) {
    fail(`unexpected exports map in packed package: ${JSON.stringify(rootExport)}`);
  }
  if (!existsSync(join(consumerDir, "node_modules", "@telemetry-tracker", "node", "dist", "index.d.ts"))) {
    fail("packed @telemetry-tracker/node is missing dist/index.d.ts");
  }

  writeFileSync(
    join(consumerDir, "esm-consumer.mjs"),
    `import { init, flush, trackEvent, middleware } from "@telemetry-tracker/node";
for (const [name, value] of Object.entries({ init, flush, trackEvent, middleware })) {
  if (typeof value !== "function") {
    throw new Error("missing export " + name);
  }
}
console.log(JSON.stringify({ ok: true, mode: "esm" }));
`
  );
  writeFileSync(
    join(consumerDir, "cjs-require.cjs"),
    `try {
  const mod = require("@telemetry-tracker/node");
  const ok = typeof mod.init === "function" && typeof mod.flush === "function";
  console.log(JSON.stringify({ ok, loaded: true }));
} catch (err) {
  console.log(JSON.stringify({ ok: false, loaded: false, code: err && err.code }));
}
`
  );
  writeFileSync(
    join(consumerDir, "cjs-fallback.cjs"),
    `(async () => {
  const mod = await import("@telemetry-tracker/node");
  if (typeof mod.init !== "function" || typeof mod.flush !== "function") {
    throw new Error("bad exports from dynamic import()");
  }
  console.log(JSON.stringify({ ok: true, mode: "cjs-dynamic-import" }));
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
`
  );

  let childNodeArgs = [];
  if (noRequireEsm) {
    const probeFile = join(workDir, "esm-probe.mjs");
    writeFileSync(probeFile, "export const value = 1;\n");
    for (const flag of ["--no-experimental-require-module", "--no-require-module"]) {
      const probe = run(
        "node",
        [flag, "-e", `require(${JSON.stringify(probeFile)})`],
        { cwd: consumerDir, allowError: true }
      );
      if (probe.status !== 0 && /ERR_REQUIRE_ESM/.test(probe.stderr)) {
        childNodeArgs = [flag];
        break;
      }
    }
    if (childNodeArgs.length === 0) {
      console.log("note: this Node version cannot disable require(esm); running the enabled path");
    }
  }

  const esm = run("node", [...childNodeArgs, "esm-consumer.mjs"], { cwd: consumerDir });
  if (esm.status !== 0 || !/"ok":true/.test(esm.stdout)) {
    fail(`ESM import failed: ${esm.stdout}${esm.stderr}`);
  }
  console.log(`ok ESM import (${process.version})`);

  const cjs = run("node", [...childNodeArgs, "cjs-require.cjs"], { cwd: consumerDir });
  if (cjs.status !== 0) {
    fail(`CommonJS require consumer crashed: ${cjs.stdout}${cjs.stderr}`);
  }
  const cjsResult = JSON.parse(cjs.stdout.trim().split("\n").pop());
  if (cjsResult.loaded) {
    if (!cjsResult.ok) {
      fail(`require() loaded the package without the expected exports: ${cjs.stdout}`);
    }
    console.log("ok CommonJS require() returns the SDK exports (require(esm) enabled)");
  } else if (cjsResult.code === "ERR_REQUIRE_ESM") {
    console.log("ok CommonJS require() fails with ERR_REQUIRE_ESM (require(esm) disabled or unavailable)");
  } else {
    fail(`require() failed with an unexpected error: ${cjs.stdout}`);
  }

  const fallback = run("node", [...childNodeArgs, "cjs-fallback.cjs"], { cwd: consumerDir });
  if (fallback.status !== 0 || !/"ok":true/.test(fallback.stdout)) {
    fail(`CommonJS dynamic import() fallback failed: ${fallback.stdout}${fallback.stderr}`);
  }
  console.log("ok CommonJS async import() fallback works");

  writeFileSync(
    join(consumerDir, "types-consumer.ts"),
    `import { init, flush, middleware, type TelemetryNodeConfig } from "@telemetry-tracker/node";

const config: TelemetryNodeConfig = {
  ingestUrl: "https://example.test",
  app: "consumer",
};
init(config);
const mw: ReturnType<typeof middleware> = middleware({ trackRequestBody: false });
void mw;
export const done: Promise<void> = flush();
`
  );
  writeFileSync(
    join(consumerDir, "tsconfig.json"),
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          types: [],
        },
        include: ["types-consumer.ts"],
      },
      null,
      2
    ) + "\n"
  );
  const tscBin = join(repoRoot, "node_modules", "typescript", "bin", "tsc");
  if (!existsSync(tscBin)) {
    fail("TypeScript is not installed at the repository root; run pnpm install");
  }
  const types = run("node", [tscBin, "-p", "tsconfig.json"], { cwd: consumerDir });
  if (types.status !== 0) {
    fail(`TypeScript type resolution check failed: ${types.stdout}${types.stderr}`);
  }
  console.log("ok TypeScript types resolve for the packed package");
} finally {
  cleanup();
}

console.log("All packed-package consumer checks passed.");
