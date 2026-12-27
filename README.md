# Mesina Farms Webmail 1.4.3

Business webmail for `email.mesina.farm`, using Purelymail IMAP/SMTP, Node.js 22, Docker Compose and PostgreSQL 16.

## Release 1.4.3 — CRM-aligned workspace

This hotfix automatically loads HTTP(S) images in HTML emails, resolves inline CID images through the authenticated attachment endpoint, and corrects the two-pane grid so the message list and reader sit next to each other without a large unused gap. The message list and reader remain independently scrollable, and email images remain responsive. Existing mailbox data, credentials, settings, branding, and database volumes are preserved. Remote image hosts can still observe image requests; the webmail page URL is withheld as the HTTP referrer.

This release adds structured advanced search (sender, recipient, subject, date range, unread and starred filters) and Undo Send. Immediate compose sends are queued for a short cancellation window; use the Undo send button in the confirmation dialog to cancel delivery. The default window is 10 seconds and can be set from 5 to 60 seconds with `UNDO_SEND_SECONDS` in `.env`. Attachments are retained in the encrypted-at-rest PostgreSQL-backed send queue until delivery or cancellation.

The database change is additive (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`). Keep your existing `.env`, PostgreSQL volume, `branding/`, and `uploads/` during upgrades. This package does not implement snooze or follow-up reminders; those remain future Smart Inbox work and are not represented as available features in this release.

## Release 1.3.4 — Branding upload permissions hotfix

- Fixes `EACCES: permission denied` when uploading a company logo or favicon. The installer and updater now set ownership of the host bind-mounted `branding/` and `uploads/` directories to UID/GID `1000:1000`, which is the unprivileged `node` user in `node:22-alpine`.
- Adds `scripts/fix-permissions.sh` for manual repair. Run it as root from the release directory if permissions need to be corrected again.
- Optimizes the Dockerfile to change ownership only on `/app/branding` and `/app/uploads`, rather than recursively chowning all of `/app` and `node_modules`.
- The upload directory permission fix is included because it uses the same bind-mount pattern.


## Release 1.3.4 — IMAP Trash hotfix (includes v1.3.1 features)

- Corrected all five folder-listing calls to use `await client.list()` / `await c.list()` as required by ImapFlow.
- Fixed a separate undefined `record` variable in the Trash restore handler.
- Kept the source mailbox lock active through the IMAP move command.

- Delete moves messages to the mailbox's IMAP Trash folder; it does not immediately delete them.
- Restore returns a tracked message to its original folder.
- Users can permanently delete one Trash message after confirmation or empty the entire Trash folder after typing `EMPTY`.
- Messages moved to Trash by this application are eligible for automatic permanent deletion 25 days after the recorded move time.
- A server-side worker checks at startup and every six hours. Deletion may therefore occur up to approximately six hours after the 25-day threshold, subject to server availability and successful IMAP authentication.
- The worker runs while users are signed out by using AES-256-GCM encrypted mailbox credentials stored in PostgreSQL.
- The app displays the retention expiry date and remaining days for tracked Trash messages.
- Trash actions and automatic deletion are written to the audit log.
- Right-click any message for Reply, Reply All, Forward, Archive, Move to, Mark read/unread, Star/Unstar, Junk/Not Junk, Create auto-move rule, Trash, Restore and permanent deletion (the applicable actions depend on the current folder).

### Credential storage and automatic cleanup

See [`TRASH-RETENTION.md`](TRASH-RETENTION.md) for the retention workflow and operational details.

`CREDENTIAL_ENCRYPTION_KEY` must be exactly 64 hexadecimal characters (32 bytes). Generate it with:

```bash
openssl rand -hex 32
```

After deploying 1.3.1, each mailbox owner must sign in once so the app can save that mailbox's credential encrypted for background cleanup. Credentials are refreshed on successful login and after an in-app password change. If an administrator resets a mailbox password, its saved encrypted credential is removed; the mailbox owner must sign in again with the new password. If a credential becomes invalid, the worker logs the failure and leaves the messages untouched.

Keep `CREDENTIAL_ENCRYPTION_KEY` private and backed up securely with `.env`. Do not change or regenerate it during an upgrade: existing encrypted credentials cannot be decrypted with a different key. Restrict access to the PostgreSQL volume and database backups because they contain encrypted mailbox credentials and other business data.

Messages already in Trash before 1.3.1 are not automatically purged because the app has no reliable timestamp for when they were moved there. They can still be manually restored or permanently removed. Only messages moved into Trash after the app records their move time receive the 25-day policy.

## Included business features from 1.3.0

- Shared company address book and department assignments.
- User roles: User, Manager, Administrator and Super Admin.
- Scheduled email sending and cancellation.
- Automatic per-mailbox rules with a background worker for new Inbox messages.

Not included in this release: delegated shared mailbox access, switching between multiple authenticated mailbox identities, and attachments on scheduled messages.

## Fresh installation

1. Install Docker Engine and the Docker Compose plugin using the official Docker guide: https://docs.docker.com/engine/install/ubuntu/
2. Extract the ZIP and enter the release directory:

   ```bash
   unzip mesina-farms-webmail-v1.3.4-fresh-install.zip
   cd mesina-farms-webmail-v1.3.4
   cp .env.example .env
   ```
3. Generate secrets:

   ```bash
   openssl rand -hex 48   # SESSION_SECRET
   openssl rand -hex 32   # CREDENTIAL_ENCRYPTION_KEY
   openssl rand -hex 32   # POSTGRES_PASSWORD
   ```
4. Set the generated values in `.env`. `CREDENTIAL_ENCRYPTION_KEY` must be exactly 64 hexadecimal characters. Configure `PURELYMAIL_API_TOKEN`, `BOOTSTRAP_ADMIN_EMAIL`, `PURELYMAIL_DEFAULT_DOMAIN`, and `APP_URL=https://email.mesina.farm`.
5. Keep `APP_BIND=127.0.0.1` when a reverse proxy runs on the same host. Keep `SESSION_SECURE=true` behind HTTPS.
6. Run:

   ```bash
   chmod +x install.sh update.sh scripts/*.sh
   ./install.sh
   ```

The installer creates `branding/` and `uploads/` with ownership matching the container Node user. This is required because these paths are bind-mounted from the host.

The app listens on `127.0.0.1:3000` by default. Configure the reverse proxy for `email.mesina.farm` to forward HTTPS traffic to the host's port 3000.

## Upgrade from 1.3.0

1. Back up PostgreSQL, `branding/`, `uploads/`, and `.env` securely before changing files.
2. Stop before running any destructive Docker commands. **Do not run `docker compose down -v`, delete the PostgreSQL volume, or change the Compose project name.**
3. Extract the v1.4.2 ZIP to a temporary directory. Copy the new release files over the existing application directory, preserving the existing `.env`, `branding/`, `uploads/`, `backups/`, and the existing directory name.
4. In the existing application directory, verify that `.env` contains a valid, stable `CREDENTIAL_ENCRYPTION_KEY` (64 hex characters). Keep the existing key if already configured; if the previous release did not have one, generate it once and retain it securely.
5. Run:

   ```bash
   chmod +x install.sh update.sh scripts/*.sh
   ./update.sh
   ```

   The update script creates a database and assets backup, rebuilds the app image, and recreates the application container without deleting the named PostgreSQL volume.
6. Verify:

   ```bash
   docker compose ps
   docker compose logs --tail=100 webmail
   curl -i http://127.0.0.1:3000/api/health
   ```

   The health response should report version `1.4.3`. Sign in to each mailbox once after deployment to register its encrypted credential for automatic Trash cleanup.

The database initialization is additive and creates the new retention tables automatically. No manual SQL migration is required.

## Backup and restore

```bash
./scripts/backup.sh
./scripts/restore.sh backups/mesina-webmail-YYYYMMDD-HHMMSS.sql.gz
```

Backups include PostgreSQL plus `branding/` and `uploads/` archives. Keep `.env` in a separate secure backup; it contains the session secret, database password and encryption key. Restore replaces the current database and requires explicit confirmation.

## Purelymail connection defaults

- IMAP: `imap.purelymail.com:993` with TLS.
- SMTP: `smtp.purelymail.com:465` with TLS.
- API base: `https://purelymail.com`.
- API authentication header: `Purelymail-Api-Token`.

Validate Purelymail API administration actions with a noncritical mailbox before managing live accounts.

## Security and operations

If logo/favicon or attachment uploads fail with `EACCES`, run `./scripts/fix-permissions.sh` as root, then retry. This changes ownership only under `branding/` and `uploads/`; it does not touch PostgreSQL data.

- Use HTTPS and do not expose port 3000 directly to the public internet.
- Protect `.env` (`chmod 600`), the PostgreSQL volume, backups and branding assets.
- HTML email is sanitized before display; remote images are blocked until the user explicitly loads them.
- Attachments are fetched from IMAP through authenticated endpoints; supported image and PDF types can be previewed inline.
- The background retention worker needs a running Webmail application, a valid saved mailbox credential, and IMAP permission to move and permanently delete messages.
- If the worker cannot safely match a message after IMAP UIDVALIDITY changes, it leaves the message untouched and logs a warning rather than risking deletion of another email.


## Right-click actions and automatic rules (v1.3.1)
Right-click any message in the message list to reply, reply all, forward, archive, move, mark read/unread, star/unstar, move to Junk or Not Junk, create an automatic move rule, move to Trash, restore, or permanently delete (when in Trash). Automatic rules inspect new Inbox messages every five minutes and can match sender, subject, or recipient text; actions are move-to-folder, mark-read, or star. Rules are per mailbox and can be enabled/disabled or deleted in **Mail rules**. Rules created now do not retroactively process older mail.


## v1.3.4 stability notes
Run `sudo ./update.sh` from the existing installation directory. The updater creates a PostgreSQL backup and an assets backup, repairs the host bind-mount permissions, rebuilds only the Webmail service, and does not remove the PostgreSQL volume or prune the previous image. Keep the existing `.env` and `CREDENTIAL_ENCRYPTION_KEY`.

Branding logo uploads accept PNG, JPG and WEBP up to 2 MB. The app logs a clear warning at startup if `/app/branding` or `/app/uploads` is not writable.


## Independent fresh installation

Run `./install.sh` from this Webmail package directory. The first run creates a private `.env` template (and generates secrets where supported); configure the remaining provider credentials and run the command again. The installer validates the Compose configuration and starts only this application's services. It never runs `down -v`, removes named volumes, or deletes existing database data. Back up existing deployments before replacing application files.


## Release 1.4.3 — CRM-aligned workspace

The workspace now shares the Mesina Farms CRM typography, navigation styling, spacing, card treatment and controls. A Webmail About section lists the recent release history. Purelymail authentication, mailbox features and independent Purelymail session behavior are unchanged. Use `./install.sh` for a standalone deployment; it does not remove persistent volumes.


## v1.4.5 update notes
Before rebuilding, repair bind-mount ownership from the extracted release directory:
```bash
sudo bash scripts/fix-permissions.sh
docker compose up -d --build
```
This does not remove or recreate the PostgreSQL volume. Do not run `docker compose down -v`.
