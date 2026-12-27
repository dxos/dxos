# Follow-ups

A small inbox beside an empty Follow-ups task list and an empty Sales funnel board: the pipeline demo asks the assistant
for a pipeline that files a task for each email that asks a question, tests it on the mail already there, then deploys
it.

- `Code`: `FollowUpsSpace.ts`, `FollowUpsSpace.test.ts`
- `Requires`: none
- `Optional`: none
- `Provides`: none
- `Clock`: mail from −300m to −20m
- `Used by`: `org.dxos.plugin-debug.template.follow-ups`

## Contents

### Mail

One `Mailbox` named after its account, me@example.com; its feed holds 9 `Message.Message`s, each sender an `Actor`
with an email. The 8 received messages are tagged `inbox`, so the mailbox's Inbox view lists them as it does synced
mail; the one the user sent is not. Three of the bodies ask a question, marked below. Each message carries a
`threadId` (`thread-<Thread>`), as synced mail does: a reply shares its original's, so the mailbox opens the two as
one conversation.

| Key                 | Thread     | From         | To    | Subject              | Body                                                  | Asks | Sent  |
| ------------------- | ---------- | ------------ | ----- | -------------------- | ----------------------------------------------------- | ---- | ----- |
| `launchChecklistRe` | `launch`   | Alice Park   | me    | Re: Launch checklist | One more item: the press note.                        | no   | −20m  |
| `invoiceRe`         | `invoice`  | Bob Okafor   | me    | Re: Invoice #1042    | Paid, thanks!                                         | no   | −30m  |
| `invoice`           | `invoice`  | Bob Okafor   | me    | Invoice #1042        | Can you approve the October invoice by Friday?        | yes  | −45m  |
| `launchChecklist`   | `launch`   | Alice Park   | me    | Launch checklist     | Here is the checklist for Thursday.                   | no   | −70m  |
| `newsletter`        | `cloud`    | Cloud Weekly | me    | This week in cloud   | Five launches worth a look this week.                 | no   | −90m  |
| `coffee`            | `coffee`   | Carol Diaz   | me    | Coffee next week     | Are you free on Tuesday morning?                      | yes  | −110m |
| `pitch`             | `leads`    | Dan Reyes    | me    | More qualified leads | We help sales teams double their qualified leads. ... | no   | −140m |
| `boardSlides`       | `slides`   | Alice Park   | me    | Slides for the board | Could you review the draft slides?                    | yes  | −230m |
| `intro`             | `intro`    | me           | Carol | Quanta Health intro  | Good to meet you at the summit. Let's talk next week. | no   | −300m |

Addresses, one company domain each: alice@lumenlabs.example (Lumen Labs), bob@northwind.example (Northwind),
carol@quantahealth.example (Quanta Health), dan@growthloop.example (Growthloop), news@cloudweekly.example (Cloud
Weekly, with a `List-Unsubscribe` header).

The user corresponds with Alice, Bob and Carol: Alice and Bob replied to the user, and the user wrote to Carol. So a
contacts stage that uses the contact rules (plugin-inbox's Inbox skill, `contacts` resource) saves those three and
skips the newsletter and the cold pitch.

### Tasks

- One `TaskSet` named Follow-ups, with no tasks, in a `Collection` named Work.

### Sales funnel

- One `Kanban` named Sales funnel, built with `Kanban.makeItems` and no items, in a `Collection` named Sales.
  `Organization` has no stage field (`status` has five fixed values), so `pivotField` is empty: the arrangement alone
  places each card, and a stage that adds an organization adds its id to a column. Columns in order: Lead, Qualified,
  Proposal, Won, Lost. The Uncategorized column is hidden.

## Flows

1. Ask the assistant for a pipeline that files a task in Follow-ups for each email that asks a question. The agent
   builds it and tests it: the list holds 3 tasks. Deploy it, and a new email that asks a question adds a fourth
   (plugin-script `PLUGIN.mdl` QA-9, `autocue/pipeline.mjs`).
2. Ask for a stage that keeps each contact's organization on the Sales funnel, in the column its mail suggests: Alice's
   Lumen Labs and Bob's Northwind already work with the user, and Carol's Quanta Health is a new lead (plugin-script
   `PLUGIN.mdl` QA-9).

## Checks

- The archive holds 1 mailbox, 9 messages, 1 task set with no tasks and 1 kanban with no items.
