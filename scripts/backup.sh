#!/usr/bin/env bash
# Backup diário do banco e dos arquivos enviados. Roda no servidor, pelo cron:
#   /bin/bash /home/USUARIO/domains/SEU_DOMINIO/ph-app/backup.sh
# Guarda 7 dias em ~/backups/diario e deixa o mais recente em ~/backups/ultimo.tar.
# O .env (senhas e APP_KEY) fica de fora do ultimo.tar de propósito: guarde-o à parte.
set -euo pipefail
APP=${1:-$(cd "$(dirname "$(readlink -f "$0")")" && pwd)}
[ -f "$APP/.env" ] || { echo "Instalação não encontrada em $APP"; exit 1; }
DESTINO=${BACKUP_DIR:-$HOME/backups}
DIAS=7

# No cron da Hostinger o "php" pode ser uma versão antiga.
PHP=$(command -v php || true)
for candidato in /opt/alt/php83/usr/bin/php /opt/alt/php84/usr/bin/php; do
  if [ -x "$candidato" ]; then PHP=$candidato; fi
done

env_value() {
  "$PHP" -r 'require $argv[1]."/vendor/autoload.php"; echo Dotenv\Dotenv::parse(file_get_contents($argv[1]."/.env"))[$argv[2]] ?? "";' "$APP" "$1"
}
DUMP=$(command -v mariadb-dump || command -v mysqldump)

umask 077
HOJE="$DESTINO/diario/$(date +%F)"
mkdir -p "$HOJE"

MYSQL_PWD=$(env_value DB_PASSWORD) "$DUMP" --single-transaction --no-tablespaces \
  -h "$(env_value DB_HOST)" -u "$(env_value DB_USERNAME)" "$(env_value DB_DATABASE)" | gzip > "$HOJE/banco.sql.gz.parcial"
mv "$HOJE/banco.sql.gz.parcial" "$HOJE/banco.sql.gz"
tar -czf "$HOJE/arquivos.tar.gz" -C "$APP" storage/app
cp "$APP/.env" "$DESTINO/env-atual"

tar -cf "$DESTINO/ultimo.tar.parcial" -C "$HOJE" banco.sql.gz arquivos.tar.gz
mv "$DESTINO/ultimo.tar.parcial" "$DESTINO/ultimo.tar"

# Apaga os dias antigos (só pastas com nome de data).
ls -1d "$DESTINO"/diario/????-??-?? | sort -r | tail -n +$((DIAS + 1)) | while read -r antigo; do rm -rf -- "$antigo"; done

date +%FT%T%z > "$APP/storage/framework/ultimo-backup"
echo "Backup feito em $HOJE ($(du -sh "$HOJE" | cut -f1))."
