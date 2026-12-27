#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node --check server/src/index.js
node --check server/src/db.js
node --check server/src/mail.js
node --check server/src/purelymail.js
node --check server/public/app.js
bash -n install.sh update.sh scripts/backup.sh scripts/restore.sh scripts/fix-permissions.sh scripts/test-release.sh

grep -q '"version": "1.4.4"' server/package.json
grep -q 'version:"1.4.4"' server/src/index.js
grep -q 'mesina-farms-webmail:1.4.4' docker-compose.yml
grep -q 'WEBMAIL · v1.4.4' server/public/index.html
grep -q 'TRASH_RETENTION_DAYS = 25' server/src/index.js
grep -q 'mail_trash_items' server/src/db.js
grep -q 'mailbox_credentials' server/src/db.js
grep -q 'aes-256-gcm' server/src/index.js
grep -q 'setInterval(purgeExpiredTrash,6\*60\*60\*1000)' server/src/index.js
grep -q 'mail.message.auto_permanently_deleted' server/src/index.js
grep -q 'contextmenu' server/public/app.js
grep -q 'action==="archive"' server/src/index.js
grep -q 'data-menu-action' server/public/app.js
grep -q 'create_move_rule' server/public/app.js
grep -q 'applyMailboxRules' server/src/index.js
grep -q 'mailbox_rule_state' server/src/db.js
grep -q 'attachments jsonb' server/src/db.js
grep -q 'undo_send.queued' server/src/index.js
grep -q 'advancedSearchBtn' server/public/app.js
grep -q 'showUndoSend' server/public/app.js
grep -q 'express-async-errors' server/package.json
grep -q 'import "express-async-errors"' server/src/index.js
grep -q 'Storage directory is not writable' server/src/index.js
grep -q '2\*1024\*1024' server/src/index.js
grep -q 'healthcheck:' docker-compose.yml
grep -q 'docker compose build --pull webmail' update.sh
if grep -Eq 'for await[^;]*\.list\(' server/src/index.js; then echo 'Invalid async-iterable ImapFlow list() usage remains' >&2; exit 1; fi
grep -q 'const boxes=await client.list()' server/src/index.js
grep -q 'new MailComposer(message).compile().build()' server/src/mail.js
grep -q 'client.append(sent.path, raw' server/src/mail.js
grep -q 'fix-permissions.sh' install.sh
grep -q 'fix-permissions.sh' update.sh

echo "Static release checks passed for Mesina Farms Webmail 1.4.4"
