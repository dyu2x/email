#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node --check server/src/index.js
node --check server/src/db.js
node --check server/src/mail.js
node --check server/public/app.js
grep -q 'version:"1.3.0"' server/src/index.js
grep -q 'mesina-farms-webmail:1.3.0' docker-compose.yml
echo "Static release checks passed for Mesina Farms Webmail 1.3.0"
