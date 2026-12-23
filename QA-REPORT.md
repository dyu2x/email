# v1.4.1 QA report

## Layout hotfix checks
- Added reader-pane sizing and responsive HTML email constraints.
- Added client-side removal of empty spacer blocks and fixed-height table layout attributes.
- Verified browser JavaScript syntax and stylesheet delivery; live mailbox rendering must still be confirmed against the user's OnlyOffice message.

## Automated checks
- Node.js syntax checks: run during packaging for server and browser JavaScript.
- Shell syntax checks: run for installer, updater, and maintenance scripts.
- Release assertions: verify version tags, retained Trash worker, encrypted credential storage, advanced search controls, Undo Send queue, and attachment persistence.
- ZIP integrity: verify archive contents with `unzip -t`.

## Scope and limitations
- No live Purelymail SMTP/IMAP delivery test was performed in this build environment.
- No live Docker deployment or PostgreSQL upgrade was run against the user's production data.
- Undo Send cancels while the queued record remains in `queued` state; once the worker has claimed the job as `processing`, cancellation is no longer guaranteed.
- Advanced search date and boolean filters are implemented through IMAP search criteria.
- Snooze and follow-up reminders are deferred; this release does not claim those features.
