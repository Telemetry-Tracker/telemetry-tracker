# Generic pinned Linux retention-worker validation runtime.
FROM node:22.24.0-trixie-slim@sha256:4fa781329bf1a95b21f588c5594c9e4985b2c52f8bcf9ae894281814224359de AS node-dist
FROM rockylinux/rockylinux:10-minimal@sha256:8dff293484bb7ea30932d1c0de072958267f58a79de88470a8dd408b5aff67d1 AS runtime-base
RUN set -eux; \
    if command -v microdnf >/dev/null; then pm=microdnf; else pm=dnf; fi; \
    "$pm" -y --setopt=install_weak_deps=0 upgrade; \
    "$pm" -y --setopt=install_weak_deps=0 install ca-certificates openssl libgcc libstdc++ tzdata zlib-ng-compat; \
    for pkg in glibc glibc-common glibc-minimal-langpack; do \
      test "$(rpm -q --qf '%{VERSION}-%{RELEASE}.%{ARCH}' "$pkg")" = '2.39-147.el10_3.3.x86_64'; \
    done; \
    rpm -q glibc glibc-common glibc-minimal-langpack openssl ca-certificates libgcc libstdc++ tzdata zlib-ng-compat; \
    "$pm" clean all
COPY --from=node-dist /usr/local/bin/node /usr/local/bin/node
RUN node --version && test "$(node --version)" = 'v22.24.0' && openssl version && test -s /etc/pki/tls/certs/ca-bundle.crt
ENV SSL_CERT_FILE=/etc/pki/tls/certs/ca-bundle.crt

FROM runtime-base AS base
COPY --from=node-dist /usr/local/lib/node_modules/corepack /usr/local/lib/node_modules/corepack
RUN ln -s /usr/local/lib/node_modules/corepack/dist/corepack.js /usr/local/bin/corepack && \
    corepack enable && corepack prepare pnpm@9.15.9 --activate

FROM base AS build
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml CHANGELOG.md ./
COPY apps/api apps/api
RUN pnpm install --frozen-lockfile --filter api...
RUN pnpm --filter api build
RUN pnpm --filter api deploy --prod /out && \
    cd /out && node node_modules/prisma/build/index.js generate

RUN test -n "$(find /out/node_modules -name 'libquery_engine-rhel-openssl-3.0.x.so.node' -print -quit)" && \
    test -n "$(find /out/node_modules -name 'schema-engine-rhel-openssl-3.0.x' -print -quit)" && \
    cd /out && node node_modules/prisma/build/index.js -v | grep -Eq 'Computed binaryTarget[[:space:]]*:[[:space:]]*rhel-openssl-3.0.x'

FROM runtime-base AS runner
RUN set -eux; ! command -v npm; ! command -v pnpm; ! command -v corepack
ENV HOME=/tmp
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=0:1000 /out /app
RUN chmod -R g+rX /app
USER 1000:1000
EXPOSE 8080
CMD ["node", "dist/index.js"]
