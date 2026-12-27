#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p branding uploads backups
if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run this script as root so it can assign bind-mount ownership to the container's node user (1000:1000)." >&2
  exit 1
fi
# These are bind-mounted into the container, which runs as node UID/GID 1000.
# Recursive ownership also repairs files created by older root-run containers.
chown -R 1000:1000 branding uploads
find branding uploads -type d -exec chmod 775 {} +
find branding uploads -type f -exec chmod 664 {} +
printf '%s\\n' "Branding and uploads storage is now writable by the Webmail container (UID/GID 1000)."
