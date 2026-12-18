# Purelymail integration notes

This release uses Purelymail IMAP/SMTP for mailbox access and the Purelymail REST API for account administration.

API operations used:
- `listUser`
- `createUser`
- `deleteUser`
- `modifyUser` (password updates)
- `listRoutingRules`
- `createRoutingRule`
- `deleteRoutingRule`

API authentication header: `Purelymail-Api-Token`.

The request/response shapes were cross-checked against a community-maintained OpenAPI description and Purelymail's public documentation. The OpenAPI description is not published by Purelymail as an official contract. Therefore, the API administration actions must be validated with a low-risk test mailbox and alias before managing live accounts. The application deliberately reports API errors rather than pretending a local profile update changed a Purelymail mailbox.

Purelymail alias addresses are routing rules. They do not have separate mailbox passwords or inbox storage; route them to one or more real mailboxes. A mailbox is required for a separate login and inbox.

Purelymail's own documentation explains user mailboxes, routing rules, and the single account administrator model:
- https://purelymail.com/docs/users
- https://purelymail.com/docs/routing
- https://purelymail.com/docs/faq
