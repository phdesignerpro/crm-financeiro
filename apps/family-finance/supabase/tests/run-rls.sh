#!/usr/bin/env bash
# Sobe um Postgres temporário, aplica auth_stub + migrações e roda os testes de RLS.
# Uso: npm run test:rls   (requer binários do PostgreSQL 14+; usa o usuário "postgres" se rodar como root)
set -euo pipefail
cd "$(dirname "$0")/../.."
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
PORT=${PGPORT_TEST:-54329}
DIR=$(mktemp -d); mkdir "$DIR/sql"; cp -r supabase/migrations supabase/tests "$DIR/sql/"; SQLDIR="$DIR/sql"
RUN=""; if [ "$(id -u)" = "0" ]; then chown -R postgres "$DIR"; chmod a+rx "$DIR"; RUN="su postgres -c"; fi
run() { if [ -n "$RUN" ]; then $RUN "$*"; else bash -c "$*"; fi; }
cleanup() { run "$PGBIN/pg_ctl -D $DIR/data stop -m fast >/dev/null 2>&1" || true; rm -rf "$DIR"; }
trap cleanup EXIT
run "$PGBIN/initdb -D $DIR/data -A trust -U postgres >/dev/null"
run "$PGBIN/pg_ctl -D $DIR/data -o '-p $PORT -k $DIR -c listen_addresses=' -w start >/dev/null"
PSQL="$PGBIN/psql -h $DIR -p $PORT -U postgres -v ON_ERROR_STOP=1 -q -X"
run "$PSQL -d postgres -c 'create database t'"
run "$PSQL -d t -f $SQLDIR/tests/auth_stub.sql"
for f in $SQLDIR/migrations/*.sql; do run "$PSQL -d t -f $f"; done
for f in $SQLDIR/tests/rls.sql $SQLDIR/tests/rls_v02.sql $SQLDIR/tests/rls_v03.sql $SQLDIR/tests/rls_v04.sql $SQLDIR/tests/rls_v05.sql $SQLDIR/tests/rls_v06.sql $SQLDIR/tests/rls_v07.sql $SQLDIR/tests/rls_v08.sql $SQLDIR/tests/rls_v09.sql $SQLDIR/tests/rls_v10.sql $SQLDIR/tests/rls_v11.sql $SQLDIR/tests/rls_v12.sql $SQLDIR/tests/rls_v13.sql $SQLDIR/tests/rls_v14.sql $SQLDIR/tests/rls_v15.sql $SQLDIR/tests/rls_v16.sql $SQLDIR/tests/rls_v17.sql $SQLDIR/tests/rls_v18.sql $SQLDIR/tests/rls_v19.sql $SQLDIR/tests/rls_v20.sql; do run "$PSQL -d t -o /dev/null -f $f"; done
