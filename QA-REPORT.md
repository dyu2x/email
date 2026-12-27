# v1.4.2 QA report

## Email image and reader layout checks
- Added CID lookup for inline images and routed matching images through the authenticated message-attachment endpoint.
- Enabled HTTP(S) remote images in HTML email bodies with `referrerPolicy="no-referrer"` and lazy loading.
- Corrected the desktop two-column grid sizing and removed conflicting percentage width from the message-list grid item.
- Kept the message list and message reader independently scrollable; retained the compact stacked layout on small screens.
- Browser JavaScript and server JavaScript syntax checks passed.
- Live mailbox rendering must still be confirmed against the user's OnlyOffice, Rocket.Chat, and ChatGPT messages.

## Automated checks
- Node.js syntax checks: passed for server and browser JavaScript.
- Shell syntax checks: passed for installer, updater, and maintenance scripts.
- Release assertions: passed for version tags, retained Trash worker, encrypted credential storage, advanced search controls, Undo Send queue, and attachment persistence.
- ZIP integrity: verified after packaging.

## Scope and limitations
- No live Purelymail SMTP/IMAP delivery test was performed in this build environment.
- No live Docker deployment or PostgreSQL upgrade was run against production data.
- Remote email images are fetched directly from their originating hosts. The webmail page URL is not sent as a referrer, but remote hosts may still observe the request and use tracking pixels.
- No database migration; existing mailbox data, credentials, settings, and volumes are preserved.


## v1.4.5 targeted checks
- Corrected the IMAP APPEND flags argument from an options object to the flags array expected by ImapFlow.
- Added success logging only after the IMAP APPEND operation resolves.
- Added host-side recursive ownership and write-permission repair for branding/uploads.
- Live Purelymail SMTP/IMAP testing is still required before claiming provider-side verification.
