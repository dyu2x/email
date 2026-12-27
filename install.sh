#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
command -v docker >/dev/null || { echo "Docker is required."; exit 1; }
docker compose version >/dev/null || { echo "Docker Compose plugin is required."; exit 1; }
if [ ! -f .env ]; then cp .env.example .env; chmod 600 .env;
  if command -v openssl >/dev/null; then
    sed -i.bak "s/REPLACE_WITH_AT_LEAST_64_RANDOM_CHARACTERS/$(openssl rand -hex 48)/; s/REPLACE_WITH_64_HEX_CHARACTERS/$(openssl rand -hex 32)/; s/REPLACE_WITH_A_LONG_RANDOM_PASSWORD/$(openssl rand -hex 24)/" .env; rm -f .env.bak
  fi
  echo "Created .env. Set APP_URL, BOOTSTRAP_ADMIN_EMAIL and PURELYMAIL_API_TOKEN, then run ./install.sh again."; exit 2;
fi
if grep -Eq 'REPLACE_WITH|CHANGE_ME' .env; then echo "Please replace placeholders in .env."; exit 2; fi
docker compose config >/dev/null
if [ "$(id -u)" -eq 0 ]; then bash scripts/fix-permissions.sh; else echo "Run scripts/fix-permissions.sh as root before starting if the branding/uploads bind mounts are not writable."; fi
docker compose up -d --build
echo "Webmail deployment started. Existing volumes are preserved."
