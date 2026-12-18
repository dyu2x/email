# v1.3.1 release checks

- JavaScript syntax checks passed for `server/src/index.js`, `server/src/db.js`, `server/src/mail.js`, and `server/public/app.js`.
- Shell syntax checks passed for `install.sh`, `update.sh`, `scripts/backup.sh`, and `scripts/restore.sh`.
- `scripts/test-release.sh` passed its release-marker and feature-presence checks.
- The database initialization is additive: it creates encrypted credential, Trash-retention, mailbox-rule, and rule-cursor tables with `IF NOT EXISTS` and adds no destructive migration.

## Runtime verification limitation

The build environment used to prepare this archive does not have Docker installed, so a container image build, live PostgreSQL migration, and live Purelymail IMAP test could not be run here. Run the post-install verification in `README.md` on the target Ubuntu/Proxmox host before relying on automated deletion. The retention worker deliberately leaves messages untouched when it cannot safely match a stale IMAP UID.
