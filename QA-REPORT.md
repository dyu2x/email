# v1.4.0 QA report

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
