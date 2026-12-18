# Business Management v1.3.0

- Shared address book: company-wide contacts; Manager/Admin/Super Admin can create and remove; authenticated users can search.
- Departments: Super Admin creates departments and assigns users.
- Roles: User, Manager, Administrator, Super Admin. Super Admin controls role assignment.
- Scheduled sending: due queue worker runs in the app process; messages are text/HTML only. Credentials are encrypted at rest with the configured key and erased after dispatch.
- Rules: schema and CRUD API are included, but automatic execution is deliberately deferred.
- Not included: actual delegated IMAP access to another mailbox, multi-identity mailbox switching, attachments on scheduled messages, and automatic mail-rule processing.
