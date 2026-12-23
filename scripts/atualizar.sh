#!/usr/bin/env bash
# Atualiza uma instalação existente, com backup antes. Uso (no servidor):
#   bash atualizar.sh ~/ph-growth-studio-vX.Y.Z-producao.zip [pasta-do-dominio]
set -euo pipefail
ZIP=$(readlink -f "${1:?Informe o caminho do ZIP de produção}")
SITE=${2:-$HOME/domains/app.phgrowth.com.br}
APP="$SITE/ph-app"
BACKUP="$HOME/backups/$(date +%Y%m%d-%H%M%S)"

[ -f "$ZIP" ] || { echo "ZIP não encontrado: $ZIP"; exit 1; }
[ -f "$APP/.env" ] || { echo "Instalação não encontrada em $APP"; exit 1; }

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
unzip -q "$ZIP" -d "$WORK"
[ -f "$WORK/ph-app/artisan" ] && [ -f "$WORK/public_html/index.php" ] || { echo "Este não é um pacote de produção."; exit 1; }

echo "1/4 Backup em $BACKUP"
umask 077
mkdir -p "$BACKUP"
env_value() {
  php -r 'require $argv[1]."/vendor/autoload.php"; echo Dotenv\Dotenv::parse(file_get_contents($argv[1]."/.env"))[$argv[2]] ?? "";' "$APP" "$1"
}
DUMP=$(command -v mariadb-dump || command -v mysqldump)
MYSQL_PWD=$(env_value DB_PASSWORD) "$DUMP" --single-transaction --no-tablespaces \
  -h "$(env_value DB_HOST)" -u "$(env_value DB_USERNAME)" "$(env_value DB_DATABASE)" | gzip > "$BACKUP/banco.sql.gz"
tar -czf "$BACKUP/arquivos.tar.gz" -C "$APP" .env storage/app
umask 022

echo "2/4 Copiando a nova versão"
cd "$APP"
php artisan down
trap 'rm -rf "$WORK"; echo "A atualização falhou. O sistema ficou em manutenção; o backup está em $BACKUP"' EXIT
cp -a "$WORK/ph-app/." "$APP/"
rm -rf "$SITE/public_html/app/assets"
cp -a "$WORK/public_html/." "$SITE/public_html/"
cp "$WORK/VERSION" "$WORK/CHANGELOG.md" "$SITE/"

echo "3/4 Atualizando o banco"
php artisan config:clear
php artisan route:clear
php artisan view:clear
php artisan migrate --force
php artisan config:cache
php artisan route:cache

echo "4/4 Conferindo"
php artisan up
trap 'rm -rf "$WORK"' EXIT
php artisan app:doctor || echo "Atenção: confira os itens marcados com [falha] acima."
echo "Atualizado para a versão $(cat "$WORK/VERSION"). Backup em $BACKUP"
