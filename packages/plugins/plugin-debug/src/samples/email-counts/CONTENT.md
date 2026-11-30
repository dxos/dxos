# Email counts

A small inbox beside a "Contacts" table whose email counts are all zero. The script demo (plugin-script
`PLUGIN.mdl` QA-3) asks the assistant for a script that fills the counts in from the mail, then runs it once.

## Contents

### Mail

Six messages in one mailbox named Inbox, dated minutes to hours before the space is created.

| From       | Address           | Messages |
| ---------- | ----------------- | -------- |
| Alice Park | alice@example.com | 3        |
| Bob Okafor | bob@example.com   | 2        |
| Carol Diaz | carol@example.com | 1        |

### Contacts

A table named Contacts over a type stored in the space (`com.example.type.contact`), with the columns
Name, Email and Emails. One row per sender above, every Emails value `0`.

## Flows

1. Create a script, ask the assistant to count each contact's emails, run it once, and see the counts.

## Checks

- After the script runs, Emails reads 3, 2 and 1 for Alice, Bob and Carol.
