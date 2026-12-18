# Changelog — Mesina Farms Webmail

## 1.3.2 — IMAP Trash hotfix

- Fixed all IMAP folder-list calls to await the Promise-returning `ImapFlow.list()` API.
- Fixed the Trash restore handler to define and use the selected retention record safely.
- Kept the source mailbox selected until the message move command completes, preventing UID operations against an unintended selected mailbox.
- Retained encrypted persistent mailbox credentials and the 25-day automatic Trash retention worker.
- Kept the v1.3.1 right-click actions and automatic mailbox rules.

# Changelog — Mesina Farms Webmail

## 1.3.1 — Trash Management & 25-Day Retention
- Added a message-level **Move to Trash** action instead of immediate deletion.
- Added restore-to-original-folder support for messages with recorded Trash metadata.
- Added explicit, confirmation-protected permanent deletion from Trash.
- Added confirmation-protected Empty Trash action.
- Added 25-day retention measured from the time the message is moved to Trash.
- Added a server-side cleanup worker that runs at startup and every six hours.
- Added per-mailbox encrypted credential storage so retention cleanup can run while users are signed out. Credentials are encrypted with `CREDENTIAL_ENCRYPTION_KEY`.
- Added retention audit events, Trash timestamps, and remaining-retention display in the message detail.
- Added UIDVALIDITY checks to restore and permanent-delete actions to reduce the risk of acting on a different message after mailbox synchronization.
- Improved UID recovery after UIDVALIDITY changes by matching both Message-ID and internal date.
- Added a right-click context menu with Reply, Reply All, Forward, Archive, Move to, read/unread, star/unstar, Junk, Trash, Restore and permanent-delete actions.
- Added backend IMAP actions with audit logging for archive, move, Junk, read state and star state.
- Added version 1.3.1 to the application interface and health endpoint.

## Compatibility
- Existing PostgreSQL volume and v1.3.0 data are preserved.
- `initDb()` creates the new tables automatically; no manual SQL migration is required.
- Existing mailbox messages are untouched. Only messages moved to Trash after this release receive a 25-day retention record.


## 1.3.1
- Added encrypted persistent mailbox credentials for background 25-day Trash cleanup.
- Added right-click message actions: reply, reply all, forward, archive, move, read state, star, junk/not junk, Trash, restore, and permanent delete.
- Added automatic mailbox rules with sender/subject/recipient matching and move, mark-read, or star actions; rules run against new Inbox mail on a five-minute polling cycle and can be managed in the Mail rules panel.
