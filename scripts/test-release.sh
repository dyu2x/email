#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node --check server/src/index.js
node --check server/src/db.js
node --check server/src/mail.js
node --check server/src/purelymail.js
node --check server/public/app.js
bash -n install.sh update.sh scripts/backup.sh scripts/restore.sh

grep -q '"version": "1.3.2"' server/package.json
grep -q 'version:"1.3.2"' server/src/index.js
grep -q 'mesina-farms-webmail:1.3.2' docker-compose.yml
grep -q 'WEBMAIL · v1.3.2' server/public/index.html
grep -q 'TRASH_RETENTION_DAYS = 25' server/src/index.js
grep -q 'mail_trash_items' server/src/db.js
grep -q 'mailbox_credentials' server/src/db.js
grep -q 'aes-256-gcm' server/src/index.js
grep -q 'setInterval(purgeExpiredTrash,6\*60\*60\*1000)' server/src/index.js
grep -q 'mail.message.auto_permanently_deleted' server/src/index.js
grep -q 'uidValidity:m.uidValidity' server/public/app.js
grep -q 'CREDENTIAL_ENCRYPTION_KEY' .env.example
grep -q 'TRASH-RETENTION.md' README.md
grep -q 'contextmenu' server/public/app.js
grep -q 'action==="archive"' server/src/index.js
grep -q 'data-menu-action' server/public/app.js
grep -q 'create_move_rule' server/public/app.js
grep -q 'rulesBtn' server/public/index.html
grep -q 'applyMailboxRules' server/src/index.js
grep -q 'mailbox_rule_state' server/src/db.js
grep -q 'app.patch("/api/mail/rules/:id"' server/src/index.js
grep -q 'context-menu' server/public/style.css

grep -q 'const record=rows\[0\]||null' server/src/index.js
if grep -Eq 'for await[^;]*\.list\(' server/src/index.js; then echo 'Invalid async-iterable ImapFlow list() usage remains' >&2; exit 1; fi
grep -q 'const moveLock=await c.getMailboxLock(trashPath)' server/src/index.js
grep -q 'const boxes=await client.list()' server/src/index.js
echo "Static release checks passed for Mesina Farms Webmail 1.3.2"
