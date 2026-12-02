# Email counts

A small inbox beside a Contacts table whose email counts are all zero: the script demo asks the assistant for a script
that fills the counts in from the mail, then runs it once.

- `Code`: `EmailCountsSpace.ts`, `EmailCountsSpace.test.ts`
- `Requires`: none
- `Optional`: none
- `Provides`: none
- `Clock`: mail from −230m to −20m
- `Used by`: `org.dxos.plugin-debug.template.email-counts`

## Contents

### Mail

One `Mailbox` named Inbox; its feed holds 6 `Message.Message`s, each sender an `Actor` with an email.

| Key           | From       | Address           | Messages |
| ------------- | ---------- | ----------------- | -------- |
| `alice`       | Alice Park | alice@example.com | 3        |
| `bob`         | Bob Okafor | bob@example.com   | 2        |
| `carol`       | Carol Diaz | carol@example.com | 1        |

Messages, newest first:

| Key                  | From    | Subject              | Sent  |
| -------------------- | ------- | -------------------- | ----- |
| `launchChecklist`    | `alice` | Launch checklist     | −20m  |
| `invoice`            | `bob`   | Invoice #1042        | −45m  |
| `launchChecklistRe`  | `alice` | Re: Launch checklist | −70m  |
| `coffee`             | `carol` | Coffee next week?    | −110m |
| `invoiceRe`          | `bob`   | Re: Invoice #1042    | −160m |
| `boardSlides`        | `alice` | Slides for the board | −230m |

### Contacts

- One stored type `com.example.type.contact` (label Contact), fields `name`, `email`, `emails` (number).
- One `Table.Table` named Contacts over that type, columns Name, Email and Emails, in a `Collection` named People.
- 3 contacts, `alice`, `bob` and `carol` above, every `emails` `0`.

## Flows

1. Create a script, ask the assistant to count each contact's emails, run it once, and see the counts
   (plugin-script `PLUGIN.mdl` QA-3, `autocue/run-once.mjs`).
2. Then ask for it to run on every new email: the agent adds a routine whose trigger on the Inbox feed fires the
   script; a new email from `carol` takes her count to 2 (plugin-script `PLUGIN.mdl` QA-4, same autocue).

## Checks

- The archive holds 1 mailbox, 6 messages and 1 table.
