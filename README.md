# Mesina Farms Webmail 1.3.0

Standalone Purelymail-powered webmail for `email.mesina.farm`. Docker Compose + PostgreSQL 16.

## 1.2.0 changes
- Server-side pagination (30 messages per page) and search across sender, recipient, subject and body.
- Sanitized HTML email display with remote images blocked by default and an explicit per-message load action.
- PDF inline preview, rich-text composition, reply quoting and forwarding.
- Saved per-mailbox email templates and profile signatures.
- Custom IMAP folder creation and navigation.
- Lightweight conversation grouping by normalized subject and correspondent.
- Existing PostgreSQL data is preserved; no database migration is required.

## 1.1.0 changes
- Removed the Purelymail credential helper line from the login page.
- Refreshed the workspace with a clean, Twenty CRM-inspired responsive interface.
- Added hover, active, and keyboard focus feedback to navigation and action controls.
- Fixed company logo uploads for PNG, JPG/JPEG, and WEBP, with actual file-signature validation and a 5 MB limit.
- Added multi-file outgoing attachments (up to 10 files, 20 MB each, 25 MB combined).
- Added incoming attachment display and authenticated attachment retrieval.
- Image attachments (PNG, JPEG, GIF, WEBP) preview inside the message; other file types open as downloads.
- Added MIME message parsing and branding HEX color validation.

## Included capabilities
- Purelymail IMAP login; no local mailbox passwords are stored.
- IMAP folder listing and paginated mailbox view.
- Send email through Purelymail SMTP.
- Admin mailbox creation, password reset, deletion, aliases/routing, audit log, profiles and branding.
- PostgreSQL-backed sessions, profiles, settings and audit history.

## Fresh install (Ubuntu 22.04/24.04)
1. Install Docker Engine and the Docker Compose plugin using the official guide: https://docs.docker.com/engine/install/ubuntu/
2. Extract the ZIP and enter the folder:
   ```bash
   unzip mesina-farms-webmail-v1.2.0-fresh-install.zip
   cd mesina-farms-webmail-v1.2.0
   cp .env.example .env
   ```
3. Generate secrets:
   ```bash
   openssl rand -hex 48
   openssl rand -hex 32
   ```
   Set unique values for `SESSION_SECRET`, `POSTGRES_PASSWORD`, and `CREDENTIAL_ENCRYPTION_KEY` in `.env`. The credential key must be exactly 64 hexadecimal characters.
4. Configure `PURELYMAIL_API_TOKEN`, `BOOTSTRAP_ADMIN_EMAIL`, `PURELYMAIL_DEFAULT_DOMAIN`, and `APP_URL=https://email.mesina.farm`.
5. Keep `APP_BIND=127.0.0.1` when a reverse proxy runs on the same host, and `SESSION_SECURE=true` behind HTTPS.
6. Start:
   ```bash
   chmod +x install.sh update.sh scripts/*.sh
   ./install.sh
   ```

The app listens on `127.0.0.1:3000` by default. Configure Nginx Proxy Manager or another reverse proxy to forward HTTPS traffic for `email.mesina.farm` to port 3000 over HTTP on the host.

## Logo upload
Sign in as the application Super Admin, open Administration → Branding, choose a PNG, JPG/JPEG, or WEBP image (maximum 5 MB), then select **Upload logo**. The logo is persisted in `./branding`, mounted at `/app/branding` in the container.

## Email attachments
Compose an email and use **Attach files**. Maximum 10 files, 20 MB per file, and 25 MB combined. Incoming image attachments in PNG, JPEG, GIF, or WEBP are previewed in the message view. PDF attachments can be previewed inline in supported browsers; other attachments are served as downloads. All attachment requests require an authenticated mailbox session.

## Backup and restore
```bash
./scripts/backup.sh
./scripts/restore.sh backups/mesina-webmail-YYYYMMDD-HHMMSS.sql.gz
```
The backup script saves PostgreSQL plus `branding/` and `uploads/` as separate archives. Keep a separate secure copy of `.env`; it contains secrets. The `uploads/` directory is retained for future application use; this release streams email attachments through the mail server and does not persist them in uploads.

## Update
Run `./update.sh` from the extracted application directory. It runs the configured backup script, rebuilds the image, and restarts the app. Keep a copy of `.env`, PostgreSQL backups, and `branding/` before updating.

## Purelymail connection defaults
- IMAP: `imap.purelymail.com:993` TLS
- SMTP: `smtp.purelymail.com:465` TLS
- API base: `https://purelymail.com`
- API token header: `Purelymail-Api-Token`

## Security notes
- Use HTTPS; do not expose port 3000 directly to the public internet.
- Protect `.env` (`chmod 600 .env`), PostgreSQL volumes, backups, and branding assets.
- The mailbox password is encrypted in the server-side PostgreSQL session using AES-256-GCM. Changing `CREDENTIAL_ENCRYPTION_KEY` invalidates active sessions.
- Email message bodies are displayed as plain text in this release; HTML email rendering is intentionally not enabled. Raster image attachments are previewed through authenticated endpoints.
- Validate Purelymail API administration operations with a noncritical mailbox before production use.


## Mailbox productivity (1.2.0)
- Mailbox list defaults to 30 messages per page; use Newer/Older controls to navigate. Search checks sender, recipient, subject and body and displays up to the latest 500 matches.
- HTML message content is sanitized before display. Remote images are not loaded until the user selects **Load remote images**.
- Create custom folders with the ＋ control beside mailbox search. Folder creation is performed on the Purelymail IMAP mailbox.
- Use the composer formatting controls for bold and italic. Save reusable templates per mailbox and insert them by selecting a template number. Profile signatures are appended to new messages.
- Conversation grouping is a visual grouping of messages with matching normalized subject and sender on the current page; it is not a full server-side conversation archive.

## Upgrade from 1.1.0
1. Back up PostgreSQL and the `branding/` directory before upgrading.
2. Extract the 1.2.0 package into the deployment directory (or copy the updated source files into the existing deployment). Preserve `.env`, `branding/`, `uploads/` and the existing Docker volume.
3. Run `docker compose build --pull && docker compose up -d`.
4. Check `docker compose logs -f webmail` and `curl http://127.0.0.1:3000/api/health`.

The 1.2.0 release uses the existing tables (`user_profiles`, `mail_templates`, `app_settings`, `audit_logs`, and PostgreSQL sessions); no destructive SQL or migration is needed. Do not delete the existing PostgreSQL volume.


## Version 1.3.0 business management features

### Shared company directory
Authenticated users can search the shared directory. Manager, Administrator and Super Admin roles can add contacts. Super Admin can assign user roles and departments in Administration → Departments & roles. A user profile appears in the role editor after that mailbox has signed in at least once.

### Scheduled sending
Use the optional “Schedule send” field in the composer. The worker checks due messages every 15 seconds. Scheduled messages are text/HTML only (attachments are not retained). Mailbox credentials are encrypted with `CREDENTIAL_ENCRYPTION_KEY` until dispatch and cleared after success/failure. Changing the encryption key while messages are queued makes those messages unsendable; dispatch or cancel them before rotating the key.

### Mail rules
This release adds the per-mailbox rule data/API foundation. Rules can be defined by sender, subject or recipient and configured to mark read, star or move messages. Automatic IMAP rule execution and forwarding are not included yet; do not treat saved rules as active automation.

### Department and mailbox notes
Departments currently classify users and contacts; they do not create mailboxes or change Purelymail routing. Existing Purelymail mailbox and alias administration remains unchanged. Full delegated access to a shared mailbox and switching between multiple authenticated mailboxes are not provided in this release.

### Upgrade from 1.2.0
Back up PostgreSQL and the `branding/` and `uploads/` directories. Preserve `.env` and the existing `postgres_data` volume. Extract the new package over a separate working directory, copy your existing `.env`, then run `docker compose build --pull && docker compose up -d`. The application applies additive `CREATE TABLE IF NOT EXISTS` and `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements at startup. Do not remove the database volume.
