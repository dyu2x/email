# Changelog

## 1.2.0 — 2026-12-18
- Added server-side mailbox pagination (30 messages per page; configurable API limit).
- Added sender, recipient, subject and body search, capped to the latest 500 matches for responsive results.
- Added secure sanitized HTML email rendering; remote images remain blocked until explicitly enabled for that message.
- Added PDF inline preview for supported browsers.
- Added rich-text composer controls, optional saved signatures, and per-mailbox reusable templates.
- Added reply quoting and forward composition.
- Added custom IMAP folder creation and folder navigation.
- Added lightweight subject/correspondent conversation grouping within the current message page.
- Preserved Purelymail IMAP/SMTP, PostgreSQL, Docker Compose and existing user/profile data. No schema migration is required.

## 1.1.0
- Removed the Purelymail credential helper line from the login page.
- Refreshed the workspace with a clean responsive interface.
- Added multi-file outgoing attachments and authenticated incoming attachment retrieval.
- Added MIME parsing and branding validation.
