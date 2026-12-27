# Changelog

## v1.4.2 — Email Images & Reader Spacing Fix
- Load safe HTTP(S) remote images in HTML emails, with the webmail page URL withheld as the referrer.
- Resolve inline CID images against the message attachment list and serve them through the authenticated attachment endpoint.
- Correct the two-pane grid sizing so the message list and reader sit adjacent without a large unused gap.
- Keep the message list and reader independently scrollable, including on smaller screens.
- No database migration; existing data, mailbox settings, and configuration are preserved.


## v1.4.1 — Email Reader Layout Hotfix
- Fixed excessive vertical whitespace and content alignment when reading HTML emails.
- Constrained email content to the reader pane and aligned table-based layouts to the top.
- Removed empty spacer blocks and fixed-height layout attributes while preserving responsive images.
- No database migration; existing data and configuration are preserved.


## v1.4.1 — Smart Inbox & Productivity
- Added structured advanced mailbox search: sender, recipient, subject, date range, unread and starred filters.
- Added Undo Send: immediate compose sends are queued for a configurable 5–60 second cancellation window (default 10 seconds).
- Undo Send queue supports attachments and uses the existing scheduled-mail worker and cancellation endpoint.
- Added non-destructive PostgreSQL schema upgrade for queued attachment payloads.
- Preserved encrypted mailbox credentials, Purelymail connectivity, 25-day Trash retention, automatic mailbox rules, branding, and existing data volumes.

## v1.3.4 — Stability & Reliability Hotfix
- Improved upload permission handling, error responses, and health checks.
- Preserved 25-day Trash retention and encrypted persistent mailbox credentials.


## 1.4.3 — 2026-12-27
- Updated the Webmail workspace to the shared Mesina Farms CRM visual language: system font stack, compact header, navy navigation, consistent spacing, cards, borders and controls.
- Preserved Purelymail mailbox authentication, mailbox folders, message list, reading pane, composer, profile preferences and existing light/dark preference behavior.
- No changes to Purelymail account/session policy in this release.

## v1.4.4 — Sent Folder Reliability Fix
- After successful SMTP delivery, append the submitted message to the provider Sent mailbox using IMAP.
- Detect the provider Sent special-use mailbox and point the Sent navigation item to its actual folder path.
- Preserve successful delivery status if Sent-copy storage fails, avoiding unsafe automatic retries.\n
## v1.4.5 — Sent APPEND and Branding Storage Hotfix
- Corrected the IMAP APPEND call to pass the message flags in the ImapFlow-supported argument format.
- Added explicit server confirmation logging for successful Sent-copy storage.
- Kept SMTP delivery and Sent-copy storage outcomes separate to avoid duplicate sends.
- Added a host-side storage permission repair script for existing branding and uploads bind mounts.
