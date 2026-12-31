#!/usr/bin/env node
/**
 * Packed-package consumer checks for @telemetry-tracker/node.
 *
 * Packs @telemetry-tracker/core and @telemetry-tracker/node into tarballs (or
 * uses tarballs that a pack job already built), installs them into a scratch
 * consumer project, and runs:
 *   - ESM: `import { init, flush } from "@telemetry-tracker/node"`.
 *   - CommonJS: `require("@telemetry-tracker/node")`. The expected outcome is
 *     asserted per runtime and flag: it must return the SDK exports on Node
 *     versions where require(esm) is enabled by default (>=20.19.0 and
 *     >=22.12.0), and it must fail with ERR_REQUIRE_ESM on Node.js 18, on
 *     Node.js 20 before 20.19, and whenever require(esm) is turned off with
 *     --no-require-esm (--no-experimental-require-module or
 *     --no-require-module). A different outcome fails the check.
 *   - CommonJS async fallback: `await import("@telemetry-tracker/node")` from a
 *     .cjs file must work on every supported Node version (Node 18+), with and
 *     without require(esm).
 *   - Types: `tsc --noEmit` with module/moduleResolution NodeNext must resolve
 *     the package's exported types and the TypeScript build must pass.
 *
 * Usage:
 *   node scripts/test-sdk-consumer.mjs [--no-require-esm] [--tarballs-dir <dir>]
 * --no-require-esm starts child Node processes with the Node flag that
 * disables require(esm) (--no-experimental-require-module or --no-require-module)
 * and requires require() to fail with ERR_REQUIRE_ESM. This flag needs a Node
 * version that can toggle require(esm) (20.19+, 22.12+); on older versions it
 * fails instead of silently passing. (Node 18 always expects ERR_REQUIRE_ESM.)
 * --tarballs-dir <dir> skips building and packing and installs the .tgz files
 * already present in <dir>, so consumer jobs do not need a repository install.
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
const argv = process.argv.slice(2);
const noRequireEsm = argv.includes("--no-require-esm");
let tarballsDir = null;

for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg === "--no-require-esm") continue;
  if (arg === "--tarballs-dir") {
    const value = argv[i + 1];
    if (!value) failUsage("--tarballs-dir needs a directory");
    tarballsDir = resolve(value);
    i += 1;
    continue;
  }
  failUsage(`unknown argument: ${arg}`);
}

function failUsage(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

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
if (tarballsDir === null) {
  if (run("pnpm", ["--version"], { allowError: true }).status !== 0) {
    if (run("corepack", ["--version"], { allowError: true }).status === 0) {
      pnpmCmd = "corepack pnpm";
    } else {
      fail("pnpm (or corepack) is required to pack the SDK packages");
    }
  }
}

function runPnpm(args, options = {}) {
  const [cmd, ...prefix] = pnpmCmd.split(" ");
  return run(cmd, [...prefix, ...args], options);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function parseNodeVersion(version) {
  const match = /^v(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) fail(`cannot parse Node version ${version}`);
  return { major: Number(match[1]), minor: Number(match[2]) };
}

// Node enables synchronous require(esm) by default from 20.19.0 and 22.12.0.
// Node 18, Node 20 before 20.19 and all older lines keep it off.
function requireEsmEnabledByDefault(nodeVersion) {
  const { major, minor } = nodeVersion;
  if (major >= 23) return true;
  if (major === 22) return minor >= 12;
  if (major === 20) return minor >= 19;
  return false;
}

const DISABLE_REQUIRE_ESM_FLAGS = [
  "--no-experimental-require-module",
  "--no-require-module",
];

const workDir = mkdtempSync(join(tmpdir(), "tt-sdk-consumer-"));
const packageDirs = ["packages/telemetry-core", "packages/telemetry-node"];
const tarballs = [];

function tgzNameFor(pkg) {
  return `${pkg.name.replace(/^@/, "").replace(/\//g, "-")}-${pkg.version}.tgz`;
}

function cleanup() {
  if (tarballsDir === null) {
    for (const dir of packageDirs) {
      const pkg = readJson(join(repoRoot, dir, "package.json"));
      rmSync(join(repoRoot, dir, tgzNameFor(pkg)), { force: true });
    }
  }
  rmSync(workDir, { recursive: true, force: true });
}

try {
  if (tarballsDir !== null) {
    if (!existsSync(tarballsDir)) {
      fail(`tarballs directory not found: ${tarballsDir}`);
    }
    for (const dir of packageDirs) {
      const pkg = readJson(join(repoRoot, dir, "package.json"));
      const tgzName = tgzNameFor(pkg);
      const tgzPath = join(tarballsDir, tgzName);
      if (!existsSync(tgzPath)) {
        fail(`expected prebuilt tarball ${tgzName} was not found in ${tarballsDir}`);
      }
      tarballs.push({ name: pkg.name, path: tgzPath, tgzName });
    }
    console.log(`using prebuilt tarballs from ${tarballsDir}`);
  } else {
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
      const tgzName = tgzNameFor(pkg);
      const tgzPath = join(pkgDir, tgzName);
      if (!existsSync(tgzPath)) {
        fail(`expected tarball ${tgzName} was not created for ${pkg.name}`);
      }
      const outPath = join(workDir, tgzName);
      run("mv", [tgzPath, outPath]);
      tarballs.push({ name: pkg.name, path: outPath, tgzName });
    }
  }

  if (tarballs.length !== 2) {
    fail(`expected 2 tarballs, got ${tarballs.length}`);
  }

  const nodeVersion = parseNodeVersion(process.version);
  const defaultEnabled = requireEsmEnabledByDefault(nodeVersion);
  let childNodeArgs = [];
  if (noRequireEsm) {
    const probeFile = join(workDir, "esm-probe.mjs");
    writeFileSync(probeFile, "export const value = 1;\n");
    for (const flag of DISABLE_REQUIRE_ESM_FLAGS) {
      const probe = run(
        "node",
        [flag, "-e", `require(${JSON.stringify(probeFile)})`],
        { cwd: workDir, allowError: true }
      );
      if (probe.status !== 0 && /ERR_REQUIRE_ESM/.test(probe.stderr)) {
        childNodeArgs = [flag];
        break;
      }
    }
    if (childNodeArgs.length === 0) {
      if (defaultEnabled) {
        fail(
          `--no-require-esm was requested, but Node ${process.version} did not accept ${DISABLE_REQUIRE_ESM_FLAGS.join(
            " or "
          )}; the require(esm)-disabled path cannot be verified`
        );
      }
      console.log(
        `note: Node ${process.version} does not enable require(esm) and has no flag to toggle it; the default path already expects ERR_REQUIRE_ESM`
      );
    }
  }
  const flagLabel =
    childNodeArgs.length > 0
      ? ` with ${childNodeArgs[0]}`
      : noRequireEsm
        ? " (require(esm) unavailable on this version)"
        : "";
  const expectRequireLoads = defaultEnabled && childNodeArgs.length === 0;
  const expectedOutcome = expectRequireLoads ? "loads" : "ERR_REQUIRE_ESM";

  const consumerDir = join(workDir, "consumer");
  run("mkdir", ["-p", consumerDir]);
  writeFileSync(
    join(consumerDir, "package.json"),
    JSON.stringify({ name: "tt-sdk-consumer", private: true, type: "module" }, null, 2) + "\n"
  );
  const repoTscBin = join(repoRoot, "node_modules", "typescript", "bin", "tsc");
  const consumerTscBin = join(consumerDir, "node_modules", "typescript", "bin", "tsc");
  const repoTsSpec = readJson(join(repoRoot, "package.json")).devDependencies?.typescript;
  const installArgs = [
    "install",
    "--no-audit",
    "--no-fund",
    "--ignore-scripts",
    ...tarballs.map((t) => t.path),
  ];
  if (!existsSync(repoTscBin)) {
    // Isolated consumer jobs have no repository install, so bring TypeScript
    // into the scratch consumer project at the repository's version range.
    installArgs.push(`typescript@${repoTsSpec ?? "^5.6.3"}`);
  }
  const install = run("npm", installArgs, { cwd: consumerDir });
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
  console.log(JSON.stringify({ ok: false, loaded: false, code: err && err.code, message: err && err.message }));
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

  const esm = run("node", [...childNodeArgs, "esm-consumer.mjs"], { cwd: consumerDir });
  if (esm.status !== 0 || !/"ok":true/.test(esm.stdout)) {
    fail(`ESM import failed: ${esm.stdout}${esm.stderr}`);
  }
  console.log(`ok ESM import (${process.version}${flagLabel})`);

  const cjs = run("node", [...childNodeArgs, "cjs-require.cjs"], { cwd: consumerDir });
  if (cjs.status !== 0) {
    fail(`CommonJS require consumer crashed: ${cjs.stdout}${cjs.stderr}`);
  }
  const cjsResult = JSON.parse(cjs.stdout.trim().split("\n").pop());
  if (expectRequireLoads) {
    if (!cjsResult.loaded || !cjsResult.ok) {
      fail(
        `expected require() to return the SDK exports on Node ${process.version}${flagLabel} (require(esm) is on by default), got: ${cjs.stdout}`
      );
    }
    console.log(
      `ok CommonJS require() returns the SDK exports (expected: require(esm) enabled on Node ${process.version})`
    );
  } else {
    if (cjsResult.loaded || cjsResult.code !== "ERR_REQUIRE_ESM") {
      fail(
        `expected require() to fail with ERR_REQUIRE_ESM on Node ${process.version}${flagLabel}, got: ${cjs.stdout}`
      );
    }
    console.log(
      `ok CommonJS require() fails with ERR_REQUIRE_ESM (expected on Node ${process.version}${flagLabel})`
    );
  }

  const fallback = run("node", [...childNodeArgs, "cjs-fallback.cjs"], { cwd: consumerDir });
  if (fallback.status !== 0 || !/"ok":true/.test(fallback.stdout)) {
    fail(`CommonJS dynamic import() fallback failed: ${fallback.stdout}${fallback.stderr}`);
  }
  console.log(`ok CommonJS async import() fallback works (${process.version}${flagLabel})`);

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
  const tscBin = existsSync(repoTscBin) ? repoTscBin : consumerTscBin;
  if (!existsSync(tscBin)) {
    fail("TypeScript is not installed at the repository root or in the consumer project; run pnpm install");
  }
  const types = run("node", [tscBin, "-p", "tsconfig.json"], { cwd: consumerDir });
  if (types.status !== 0) {
    fail(`TypeScript type resolution check failed: ${types.stdout}${types.stderr}`);
  }
  console.log(`ok TypeScript types resolve for the packed package (expected require() outcome: ${expectedOutcome})`);
} finally {
  cleanup();
}

console.log("All packed-package consumer checks passed.");
