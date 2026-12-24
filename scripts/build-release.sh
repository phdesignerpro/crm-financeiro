#!/usr/bin/env bash
# Gera os pacotes versionados em dist/. Rode na raiz do repositório (Linux, macOS, WSL ou Git Bash).
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(cat VERSION)
NAME="ph-growth-studio-v$VERSION"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
mkdir -p dist

(cd frontend && npm ci && npm run build)

# Produção: código em ph-app/ (fora da web) e apenas os arquivos públicos em public_html/.
mkdir -p "$WORK/ph-app" "$WORK/public_html"
(cd backend && tar -cf - --exclude=./vendor --exclude=./.env --exclude=./.env.local --exclude=./tests --exclude=./phpunit.xml \
    --exclude=./public --exclude=./.phpunit.result.cache --exclude='./storage/logs/*.log' \
    --exclude='./storage/app/private/*' --exclude='./storage/framework/cache/data/*' \
    --exclude='./storage/framework/sessions/[!.]*' --exclude='./storage/framework/views/*.php' \
    --exclude='./storage/framework/testing/*' --exclude='./bootstrap/cache/*.php' .) | tar -xf - -C "$WORK/ph-app"
(cd backend/public && tar -cf - .) | tar -xf - -C "$WORK/public_html"
(cd "$WORK/ph-app" && composer install --no-dev --prefer-dist --optimize-autoloader --no-interaction)
cp scripts/backup.sh "$WORK/ph-app/"
cp VERSION DEPLOYMENT.md CHANGELOG.md scripts/atualizar.sh "$WORK/"

rm -f "dist/$NAME-producao.zip" "dist/$NAME-codigo-fonte.zip"
(cd "$WORK" && zip -qr - .) > "dist/$NAME-producao.zip"
# Código-fonte: somente o que está versionado no Git (nunca inclui .env).
git archive --format=zip --prefix="$NAME/" -o "dist/$NAME-codigo-fonte.zip" HEAD
ls -lh dist/
