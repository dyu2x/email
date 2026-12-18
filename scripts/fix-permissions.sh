#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p branding uploads backups
# node:22-alpine runs the application as UID/GID 1000:1000.
if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run this script as root so it can assign bind-mount ownership to the container's node user (1000:1000)." >&2
  exit 1
fi
chown 1000:1000 branding uploads
find branding uploads -type d -exec chmod 775 {} +
find branding uploads -type f -exec chmod 664 {} +
printf '%s\n' "Branding and uploads directories are writable by the Webmail container (node UID 1000)."
