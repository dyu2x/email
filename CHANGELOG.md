# Changelog

## 1.3.0 — Business Management Upgrade
- Shared company contact directory with role-restricted create/delete access.
- Department records and Super Admin assignment of user roles/departments.
- Added Manager role and permission enforcement for directory management.
- Per-mailbox rule definitions (match sender/subject/recipient; mark read, star, or move). Rule definitions are stored; automatic IMAP rule execution is not enabled in this release.
- Scheduled email sending with encrypted mailbox credentials, queued/sent/failed/cancelled states, and cancellation before dispatch.
- Scheduled messages are text/HTML only; attachments are not included in scheduled sends.
- Additive PostgreSQL schema initialization; existing data volumes are retained.

## 1.2.0
- Core email productivity and security improvements.
