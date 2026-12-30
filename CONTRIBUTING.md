# Contributing to Telemetry Tracker

Thanks for taking the time to contribute! Every contribution—whether it's code, documentation, bug reports, or feedback—is appreciated.

This document matches the monorepo layout and what CI runs on pull requests.

## How can I contribute?

### Ways to contribute

Every contribution, no matter how small, helps improve the project.

Some great first contributions include:

- Fixing bugs
- Improving documentation
- Writing tests
- Improving accessibility
- Improving developer experience
- Reviewing documentation

Browse [**good first issues**](https://github.com/Telemetry-Tracker/telemetry-tracker/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) and [help wanted](https://github.com/Telemetry-Tracker/telemetry-tracker/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22) on GitHub. Retention and ingest edge cases in [PRODUCTION-READINESS.md](docs/PRODUCTION-READINESS.md) are also good entry points.

Comment on an issue before opening a PR if you want to confirm scope.

## Prerequisites

- **Node.js** 22.13+ on 22.x, or 24.x / 26.x LTS; 24.x recommended. Use the latest security-patched release in the chosen line.
- **pnpm** 9 (see `package.json` / CI). For Node 26, install the pinned pnpm version directly (e.g. `npm install --global pnpm@9.15.9`) if Corepack is unavailable.
- SDK consumers have a separate [runtime compatibility policy](docs/sdk-runtime-compatibility.md).
- **PostgreSQL** 16 for local development and for API integration tests.

## Quick start

Install → run API & dashboard → verify → build → lint → tests

### 1. Install

```bash
pnpm install
docker compose up -d
cp apps/api/.env.example apps/api/.env
cp apps/dashboard/.env.example apps/dashboard/.env
pnpm db:migrate
```

### 2. Run API & dashboard

In **two terminals**:

```bash
pnpm dev:api        # http://localhost:3001
pnpm dev:dashboard  # http://localhost:3000
```

### 3. Verify

Open **http://localhost:3000** and confirm the dashboard loads (register or sign in if you want to click through the full flow).

### 4. Build, lint & tests

Before opening a PR, run:

```bash
pnpm build
pnpm lint
pnpm test
```

Default tests run Vitest smoke/unit suites. For **database-backed API integration tests** (same as CI):

```bash
export RUN_DB_INTEGRATION_TESTS=true
pnpm --filter api test
```

## Project layout

```
apps/
  api/          # Fastify API, Prisma schema and migrations
  dashboard/    # Next.js dashboard

packages/
  telemetry-core/
  telemetry-next/
  telemetry-node/
  telemetry-react-native/
  telemetry-vite-plugin/
```

SDKs are published as `@telemetry-tracker/*` on npm:

| Package | npm name |
|---------|----------|
| `packages/telemetry-core` | `@telemetry-tracker/core` |
| `packages/telemetry-next` | `@telemetry-tracker/next` |
| `packages/telemetry-node` | `@telemetry-tracker/node` |
| `packages/telemetry-react-native` | `@telemetry-tracker/react-native` |
| `packages/telemetry-vite-plugin` | `@telemetry-tracker/vite-plugin` |

Publish (maintainers): from a **clean checkout of `origin/main`** with per-package release tags pushed (so `gitHead` on npm matches the commit):

```bash
git fetch origin main --tags
git checkout main && git pull origin main
# tags on this commit, e.g. sdk-core-v1.5.0 sdk-node-v1.4.0 sdk-vite-plugin-v1.1.0
pnpm publish:packages -- --only=core,node,vite-plugin --otp=123456
# local dry run (only this combo may skip clean/tag checks):
pnpm publish:dry -- --only=core,node,vite-plugin --allow-dirty
```

The publish script:

- refuses a dirty tree, an untagged HEAD, HEAD ≠ `origin/main`, or tags not pushed to origin
- requires a tag matching each package version (`sdk-<alias>-v<version>` or `<name>@<version>`)
- stamps `gitHead`, rewrites `workspace:*` → `^<core version>` for the tarball only
- sets `TELEMETRY_SDK_RELEASE_PUBLISH=1` (package `prepublishOnly` blocks direct folder publishes)
- **aborts** if core publish fails so node is not published against a missing core

`--allow-dirty` alone is rejected for real publishes. After the first publish under the new scope, deprecate the legacy `@tacko/telemetry-*` packages with a message pointing to `@telemetry-tracker/*`.

Design and entitlement rules are summarized in [docs/ENTITLEMENTS.md](docs/ENTITLEMENTS.md); architecture in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); deployment in [DEPLOYMENT.md](DEPLOYMENT.md) and [docs/RAILWAY.md](docs/RAILWAY.md); RBAC in [docs/RBAC.md](docs/RBAC.md).

## Database migrations

Create migrations from `apps/api` context after schema changes:

```bash
pnpm db:migrate
```

Use descriptive migration names. For production, only `prisma migrate deploy` is used (see DEPLOYMENT.md).

## Pull requests

- Open PRs against **`develop`** (integration branch; **GitHub default**). Releases promote **`develop` → `main`** when a milestone is complete — see [docs/RELEASE.md](docs/RELEASE.md).
- Prefer **focused** changes: one concern per PR when possible.
- Describe **what** changed and **why** in the PR body (reproduce steps for bugs).
- If you are unsure about product or security behavior (auth, ingest, billing), open an issue first.

### Changelog

User-facing changes must add a line under **[Unreleased]** in [CHANGELOG.md](CHANGELOG.md):

- **Added** / **Changed** / **Fixed** / **Security** / **Breaking** / **Database** (if migrations or env vars)
- Skip for internal refactors, test-only, or comment-only changes

Maintainers rename `[Unreleased]` to a version when cutting a release, then push the production tag to trigger the **GitHub Release** workflow. Verify the run succeeded and `gh release view vX.Y.Z` exists with author `github-actions[bot]` (see [docs/RELEASE.md](docs/RELEASE.md)); [docs/RELEASE_NOTES_TEMPLATE.md](docs/RELEASE_NOTES_TEMPLATE.md) is the manual fallback.

### Branch naming

Use one branch per pull request. **Base branch: `develop`.**

Use lowercase kebab-case with a type prefix:

```
feature/add-slack-webhook
fix/session-memory-leak
docs/readme-improvements
```

Common prefixes: `feature/`, `fix/`, `docs/`, `test/`, `chore/`. Keep names short and descriptive.

### Commit messages

Use the imperative mood.

Good examples:

```
Fix session filtering
Improve SDK docs
Add webhook retry logic
```

### PR checklist

Before opening a PR, run locally:

```bash
pnpm lint
pnpm test
pnpm build
```

Use Postgres and `RUN_DB_INTEGRATION_TESTS=true` when you change API behavior covered by integration tests.

When you open the PR, confirm:

- [ ] Tests pass
- [ ] Lint passes
- [ ] Build succeeds
- [ ] Documentation updated (if needed)
- [ ] [CHANGELOG.md](CHANGELOG.md) updated under `[Unreleased]` (if user-facing)
- [ ] New code follows the existing style
- [ ] No breaking changes (or called out clearly in the PR description)

CI runs on pull requests to **`develop`** and **`main`** (see [.github/workflows/ci.yml](.github/workflows/ci.yml)).

### AI code review (Bugbot)

> **Temporarily paused:** the [`bugbot-review`](.github/workflows/bugbot-review.yml) required check is a **no-op success** (`BUGBOT_REVIEW_ENABLED=false`). It does not wait for Cursor Bugbot. To re-enable: set that env to `"true"` in the workflow, merge, and (if paused) turn the Cursor Bugbot GitHub App back on for this repo in the [Cursor Bugbot dashboard](https://www.cursor.com/dashboard/bugbot). Leave `bugbot-review` in branch protection — the check still runs and passes.

This repo uses [Cursor Bugbot](https://cursor.com/docs/bugbot) on GitHub pull requests (when the app is enabled). Project-specific review rules live in:

| File | Scope |
|------|--------|
| [`.cursor/BUGBOT.md`](.cursor/BUGBOT.md) | Repo-wide security, notifications, migrations |
| [`apps/api/.cursor/BUGBOT.md`](apps/api/.cursor/BUGBOT.md) | Ingest, plan limits, alerts API |
| [`apps/dashboard/.cursor/BUGBOT.md`](apps/dashboard/.cursor/BUGBOT.md) | Next.js server/client split, UI |
| [`packages/.cursor/BUGBOT.md`](packages/.cursor/BUGBOT.md) | SDK semver and public API |

**Before you push** (especially for alerts, notifications, billing, or ingest): `/review-bugbot` in Cursor is optional while the gate is paused; still useful for high-risk diffs.

**On GitHub:** when Bugbot is enabled again, comment `cursor review` or `bugbot run` on a PR to trigger a manual review. When Bugbot is wrong, resolve the thread and add an ignore rule to the relevant `BUGBOT.md` (or comment `@cursor remember …` on the PR for learned rules).

**Branch protection (maintainers):** On **`develop`**, require status checks `build`, `bugbot-review`, and `maintainer-review` (not `Cursor Bugbot` directly). On **`main`**, require `build` and `maintainer-review` (`bugbot-review` is optional). While paused, `bugbot-review` always succeeds. Set **required human approvals to 0** on both branches — `maintainer-review` enforces your approval when someone else opens a PR.

## Code of conduct

Participation is governed by the [Contributor Covenant](CODE_OF_CONDUCT.md). Please read it before contributing.

## Security

Do **not** open public issues for undisclosed vulnerabilities. See [SECURITY.md](SECURITY.md).

## License & trademark

Contributions are licensed under the project’s [MIT License](LICENSE). Using the **Telemetry Tracker** name or branding for a public hosted offering is governed separately — see [TRADEMARK.md](TRADEMARK.md).
