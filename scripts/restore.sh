#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# -ne 1 || ! -f "$1" ]]; then echo "Usage: ./scripts/restore.sh backups/file.sql.gz"; exit 1; fi
set -a; source .env; set +a
echo "WARNING: this replaces the current database."
read -r -p "Type RESTORE to continue: " answer
[[ "$answer" == "RESTORE" ]] || exit 1
docker compose stop webmail
gzip -dc "$1" | docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
docker compose start webmail
echo "Restore complete."
