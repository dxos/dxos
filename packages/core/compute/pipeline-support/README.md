# @dxos/pipeline-support

Pipeline stages to pick from for messages that people send in: mail in a mailbox or posts in a Discord channel.
Each stage is a `@dxos/pipeline` stage over the same envelope, so any subset composes in pipeline order.

| Stage | `SupportStage` | What it does |
| --- | --- | --- |
| Entity extraction | `entities` | Matches the sender to a Person and an Organization, creating what is missing. |
| RDF facts | `facts` | Reads the message as statements, questions and requests, and stores them as facts. |
| Research | `research` | Finds what the space's documents say about each question. |
| Create draft | `respond` | Drafts a cited reply to each question the documents answer. |
| Document update | `update` | Records each question the documents could not answer in the document about its topic. |
| Tasks | `triage` | Files a task for every request and every question left without a draft. |

`ingest` always runs first: it turns a `Message` into the envelope. A Discord post has an author name and no
address or subject; the stages treat it as they treat mail.

The stages use no model. A stage that fails for a message marks the message and passes it on, so one bad message
never stops the stream. Each stage takes the part that depends on the space (the document search, where drafts
and notes are written) as an option, so the package depends on no plugin.

```ts
yield* Stream.fromIterable(messages.map((message) => ({ message }))).pipe(
  SupportStage.ingest(),
  SupportStage.entities(),
  SupportStage.facts(),
  SupportStage.triage({ taskSet }),
  Pipeline.run({ sink: () => Effect.void }),
);
```

`@dxos/stories-support` runs all of them in its `Support` story, and three of them in `Picked`.
