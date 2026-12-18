# v1.3.2 release QA report

## Verified locally
- All five ImapFlow folder-listing call sites now await `list()` and consume the returned array.
- Trash restore handler now initializes `record` from the database query result.
- Trash move now issues `messageMove` while the source mailbox remains selected/locked.
- Node.js syntax checks and shell syntax checks pass.
- Release assertions and ZIP integrity checks pass.

## Not verified in this build environment
- Live Docker image build and container startup.
- Live Purelymail IMAP move/restore/delete behavior.
- Real mailbox end-to-end test of 25-day expiry.

Deploy first to the existing application directory after backing up PostgreSQL, `.env`, `branding/`, and `uploads/`. Preserve the existing PostgreSQL volume and `CREDENTIAL_ENCRYPTION_KEY`.
