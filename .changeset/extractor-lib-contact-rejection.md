---
'@dxos/extractor-lib': minor
'@dxos/plugin-inbox': patch
---

`contactRejection` names why a sender is not made a contact (`no-address`, `automated`, `not-a-correspondent`), and `ownerAddresses` infers the user's address from the mail when the mailbox name is not one, so `deriveCorrespondents` works on a mailbox named "Inbox". The Inbox skill's `contacts` recipe reports the rejection reasons and says that an inbox of first emails yields no contacts, and its `summaries` recipe summarizes every conversation a person wrote instead of only contacts' conversations.
