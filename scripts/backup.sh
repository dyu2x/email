#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups branding uploads
set -a; source .env; set +a
stamp="$(date +%Y%m%d-%H%M%S)"
docker compose exec -T db pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > "backups/mesina-webmail-${stamp}.sql.gz"
tar -czf "backups/mesina-webmail-assets-${stamp}.tar.gz" branding uploads
echo "Database backup: backups/mesina-webmail-${stamp}.sql.gz"
echo "Branding/uploads backup: backups/mesina-webmail-assets-${stamp}.tar.gz"
