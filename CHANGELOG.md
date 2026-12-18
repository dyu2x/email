# Changelog

## v1.3.4 — Stability & Reliability Hotfix
- Added Express 4 async-route error forwarding so rejected async handlers reach the centralized JSON error handler instead of crashing the process or leaving requests hanging.
- Added startup diagnostics for writable branding and uploads storage mounts.
- Aligned branding logo upload limit to 2 MB and made invalid type errors explicit.
- Added a Webmail container healthcheck using `/api/health`.
- Updated the updater to require root, verify the running database, create database/assets backups, repair bind-mount permissions, rebuild only Webmail, and retain the previous image for rollback.
- Improved permission repair to avoid recursively changing ownership of every file in large upload trees.
- Preserved IMAP Trash retention, encrypted mailbox credentials, right-click actions, and automatic mailbox rules.

## v1.3.3
- Branding and upload bind-mount permission repair.
- Docker image ownership limited to writable directories.

## v1.3.2
- Corrected IMAP folder listing and Trash handling.
