#!/usr/bin/env bash
# Builds the site (served at /) and the glasses plugin (served at /g/) into apps/site/dist.
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm tsx scripts/gen-widget.ts
pnpm --filter @caesura/glasses build
pnpm --filter @caesura/site build
rm -rf apps/site/dist/g && mkdir -p apps/site/dist/g
cp -R apps/glasses/dist/. apps/site/dist/g/
echo "build-all: site + /g/ ready in apps/site/dist"
