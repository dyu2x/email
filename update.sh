#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ "$(id -u)" -ne 0 ]]; then echo "Run update.sh as root (sudo ./update.sh)." >&2; exit 1; fi
if [[ ! -f .env ]]; then echo "Missing .env; refusing to update without existing configuration." >&2; exit 1; fi
if ! docker compose ps --status running --services | grep -q '^db$'; then
  echo "The existing database service is not running. Start the current stack before updating so a backup can be made." >&2
  exit 1
fi
./scripts/backup.sh
./scripts/fix-permissions.sh
docker compose build --pull webmail
docker compose up -d --no-deps webmail
printf '\nUpdate deployed. Expected version: 1.4.2\n'
echo "Check: docker compose ps && docker compose logs --since=5m --tail=100 webmail"
echo "No database volume was removed. Previous image retained for rollback."
