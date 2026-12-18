#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ "$(id -u)" -ne 0 ]]; then echo "Run install.sh as root (sudo ./install.sh) so storage permissions can be configured." >&2; exit 1; fi
if ! command -v docker >/dev/null 2>&1; then echo "Docker is required. Install Docker Engine first: https://docs.docker.com/engine/install/ubuntu"; exit 1; fi
if ! docker compose version >/dev/null 2>&1; then echo "Docker Compose plugin is required."; exit 1; fi
if [[ ! -f .env ]]; then cp .env.example .env; echo "Created .env. Edit it and set API token, admin email and secrets, then run ./install.sh again."; exit 0; fi
grep -q 'REPLACE_WITH' .env && { echo "Replace all REPLACE_WITH values in .env first."; exit 1; } || true
key="$(sed -n 's/^CREDENTIAL_ENCRYPTION_KEY=//p' .env | tail -n1 | tr -d '\r\"\047')"
if [[ ! "$key" =~ ^[a-fA-F0-9]{64}$ ]]; then
  echo "CREDENTIAL_ENCRYPTION_KEY must be exactly 64 hexadecimal characters (generate with: openssl rand -hex 32)."
  exit 1
fi
chmod 600 .env
mkdir -p branding uploads backups
./scripts/fix-permissions.sh
docker compose build --pull
docker compose up -d
echo "Started Mesina Farms Webmail. Check: docker compose logs -f webmail"
