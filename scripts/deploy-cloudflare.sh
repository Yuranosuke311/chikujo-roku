#!/usr/bin/env bash
# Cloudflare Pages に公開する。
# 配るのはアプリの画面に要るファイルだけ（README・docs・supabase などは配らない）。
# 使い方：npx wrangler login を済ませてから  bash scripts/deploy-cloudflare.sh
#         dist/ を作るだけなら              bash scripts/deploy-cloudflare.sh --build-only
set -euo pipefail

PROJECT="chikujo-roku"
cd "$(dirname "$0")/.."

rm -rf dist
mkdir dist
cp index.html privacy.html manifest.json icon.svg dist/
cp -r css js assets dist/

if [ "${1:-}" = "--build-only" ]; then
  echo "dist/ を作った"
  exit 0
fi
npx --no-install wrangler pages deploy dist --project-name "$PROJECT" --branch main --commit-dirty=true
