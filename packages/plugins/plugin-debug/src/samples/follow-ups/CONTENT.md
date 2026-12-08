# Follow-ups

A small inbox beside an empty Follow-ups task list: the pipeline demo asks the assistant for a pipeline that files a
task for each email that asks a question, tests it on the mail already there, then deploys it.

- `Code`: `FollowUpsSpace.ts`, `FollowUpsSpace.test.ts`
- `Requires`: none
- `Optional`: none
- `Provides`: none
- `Clock`: mail from −230m to −20m
- `Used by`: `org.dxos.plugin-debug.template.follow-ups`

## Contents

### Mail

One `Mailbox` named Inbox; its feed holds 6 `Message.Message`s, each sender an `Actor` with an email and each
tagged `inbox`, so the mailbox's Inbox view lists them as it does synced mail. Three of the bodies ask a question,
marked below.

| Key                 | From       | Subject              | Body                                           | Asks | Sent  |
| ------------------- | ---------- | -------------------- | ---------------------------------------------- | ---- | ----- |
| `launchChecklist`   | Alice Park | Launch checklist     | Here is the checklist for Thursday.            | no   | −20m  |
| `invoice`           | Bob Okafor | Invoice #1042        | Can you approve the October invoice by Friday? | yes  | −45m  |
| `launchChecklistRe` | Alice Park | Re: Launch checklist | One more item: the press note.                 | no   | −70m  |
| `coffee`            | Carol Diaz | Coffee next week     | Are you free on Tuesday morning?               | yes  | −110m |
| `invoiceRe`         | Bob Okafor | Re: Invoice #1042    | Paid, thanks!                                  | no   | −160m |
| `boardSlides`       | Alice Park | Slides for the board | Could you review the draft slides?             | yes  | −230m |

Addresses, one company domain each: alice@lumenlabs.example (Lumen Labs), bob@northwind.example (Northwind),
carol@quantahealth.example (Quanta Health).

### Tasks

- One `TaskSet` named Follow-ups, with no tasks, in a `Collection` named Work.

## Flows

1. Ask the assistant for a pipeline that files a task in Follow-ups for each email that asks a question. The agent
   builds it and tests it: the list holds 3 tasks. Deploy it, and a new email that asks a question adds a fourth
   (plugin-script `PLUGIN.mdl` QA-9, `autocue/pipeline.mjs`).

## Checks

- The archive holds 1 mailbox, 6 messages and 1 task set with no tasks.
