# Node and SDK runtime compatibility

The **Telemetry Tracker server, dashboard and repository toolchain** require Node 22.13+ on 22.x, or Node 24.x / 26.x LTS. Use the latest security-patched release in the selected line; Node 24 is the recommended default and the Docker and primary CI default. See the [Node release lifecycle](https://nodejs.org/en/about/previous-releases). Vite 7 requires Node 20.19+ or 22.12+; the locked eslint-visitor-keys 5.0.1 dependency requires at least Node 22.13 on 22.x. The repository excludes EOL Node 20 even when a tool still accepts it. CI also installs and builds the repository on supported alternative LTS lines.

This policy applies to this private workspace root, **not** to the published SDK package engines. SDKs remain ESM, target ES2020 and do not receive a new Node-engine restriction. The packed consumer matrix exercises the same published entry points under Node 18/20 (legacy compatibility checks, not security support), 22, 24 and 26; use supported Node releases for deployment. CommonJS consumers must use `await import('@telemetry-tracker/node')`; direct `require()` remains outside the existing package contract (Node 22.12 introduced unflagged synchronous ESM loading, but the SDK currently exposes an `import` condition only).

| Package | Consumer environment | Compatibility boundary |
| --- | --- | --- |
| `@telemetry-tracker/core` | Browser and Node | Browser APIs are feature-detected; no browser Node installation required. |
| `@telemetry-tracker/node` | Node ESM / CommonJS dynamic import | Consumer smoke tests cover the import and no-config operation; no new module format. |
| `@telemetry-tracker/next` | Next.js >=14 / React >=18 | Server request error hook requires Next 15+; Edge and browser runtime differ from build tooling. |
| `@telemetry-tracker/react-native` | React Native / Metro / Hermes | Node runs the host tooling, not the mobile app; use the supported version for your RN/Expo release. |
| `@telemetry-tracker/vite-plugin` | Vite >=5 | Run with the Node version required by the installed Vite release. |

The packed smoke tests verify real tarball install, package exports and basic operations outside the monorepo. They are not exhaustive browser, Next integration, Vite-build or Hermes device tests; use the existing framework-specific suites as well. See [SDK guides](../README.md#sdk) for integration details.
