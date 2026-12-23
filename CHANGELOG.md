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
