---
'@dxos/pipeline': minor
'@dxos/plugin-script': minor
---

Mailbox pipelines can be created as routines from seven templates (sender counts, contacts, message summaries, reply drafts, organization research, a sales funnel and an inbox assistant). Each routine keeps its position in the mailbox as a Cursor that its script advances after each page, so a failed run resumes where it stopped and Reset rewinds it; scripts can import `@dxos/link` and `effect/Cause`, and `Source.feed` is deprecated in favour of the `Cursor.advance` sink.
