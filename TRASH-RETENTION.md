# Trash and 25-day retention

1. The Delete action moves a message into the mailbox's IMAP Trash folder.
2. The app records the time of the move (`trashed_at`), the destination UID/UIDVALIDITY, Message-ID, and original folder.
3. Users can restore a message to its original folder while it remains in Trash.
4. Users can permanently delete one message or empty Trash after an explicit confirmation.
5. A server worker checks every six hours and permanently deletes recorded messages at or beyond 25 days from `trashed_at`.

## Credential handling
To run cleanup when a user is signed out, the app stores each successfully authenticated mailbox credential encrypted using AES-256-GCM and `CREDENTIAL_ENCRYPTION_KEY`. The credential is refreshed at login and after an in-app password change. If an administrator resets a mailbox password, the stored scheduler credential is removed; the mailbox owner must sign in once with the new password to re-enable automatic cleanup for that mailbox. Changing `CREDENTIAL_ENCRYPTION_KEY` makes stored credentials unreadable; back up `.env` securely and do not rotate this key without a planned credential refresh.

## Operational notes
- Cleanup runs at application startup (after a short delay) and every six hours. It is not an exact-to-the-minute purge at the 25-day mark; eligible messages are removed on the next successful worker run.
- If the mailbox UIDVALIDITY changes, the worker attempts a Message-ID and internal-date match. If it cannot safely identify a message, it leaves that message untouched and logs a warning rather than risking deletion of the wrong email. Restore and manual permanent-delete actions also check the mailbox UIDVALIDITY and refuse unsafe stale references.
- Messages already present in Trash before v1.3.1 are not automatically purged because their move-to-Trash timestamp is unknown.
- Verify that the Purelymail IMAP account permits message moves and expunges. The worker requires the application to be running and the mailbox credential to remain valid.


## Automatic mailbox rules
- Rules are scoped to one mailbox and match sender, recipient, or subject using case-insensitive substring matching.
- Supported actions are move to an existing folder, mark as read, and star.
- The worker checks new Inbox UIDs every five minutes. It stores a per-mailbox UID cursor so creating a rule does not retroactively process old Inbox mail.
- Rule execution requires a saved encrypted mailbox credential. The owner must sign in successfully at least once.
- Rules can be created from a message's right-click menu or from the Mail rules panel; they can be disabled or deleted there.
