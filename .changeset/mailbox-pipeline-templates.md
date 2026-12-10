---
'@dxos/plugin-script': minor
---

Seven routine templates scaffold a pipeline over a mailbox: Sender counts (totals per sender in a sheet), Contacts from mail, Summarize every message, Draft replies, Organization research, Sales funnel (a Kanban board), and Inbox assistant, which runs every stage at once. Each template starts disabled and reads only the mail past its routine's Cursor. `@dxos/pipeline-email`'s `InboxStage` gains the stages they use: `messageSummaries`, `drafts`, `research`, `funnel` and `senderCounts`. Each stage skips what an earlier run saved before it calls the model. Create routine now gives a pipeline routine its Cursor. `@dxos/plugin-sheet` exports `SheetOperationHandlerSet` and `@dxos/plugin-crm` exports `CrmOperationHandlerSet`.
