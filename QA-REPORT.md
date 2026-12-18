# v1.3.4 QA report

## Local checks performed
- JavaScript syntax checks for all server and browser JavaScript files.
- Shell syntax checks for installer, updater, backup, restore, and permission scripts.
- Release assertions for version, async error forwarding, IMAP list calls, 25-day Trash retention, encrypted credentials, upload validation, healthcheck, and updater safety.
- ZIP archive integrity check.

## Deployment checks still required on the Proxmox host
- Build and start with the existing `.env` and PostgreSQL volume.
- Confirm `/api/health` returns HTTP 200 and Docker marks Webmail healthy.
- Confirm `docker compose exec webmail sh -lc 'test -w /app/branding && test -w /app/uploads'`.
- Upload a PNG no larger than 2 MB; verify the logo persists after container recreation.
- Test message move to Trash from both the message action and context menu; restore; manual permanent delete; automatic 25-day retention.
- Test automatic mailbox rules and review logs for unhandled rejections.

No live Docker build or Purelymail IMAP/SMTP integration test was available in the build environment. Do not describe deployment-level tests as passed until run on the target host.
