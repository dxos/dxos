# Conversation facts: one background pipeline for chat, email, Discord and calls — design

Status: **approved 2026-12-24 (Rich)**: EDGE runs it once and any member turns it on; a deleted message's facts are forgotten;
email moves to the shared pipeline in the first PR; built on main after [PR 14892](https://github.com/dxos/dxos/pull/14892), which has merged. Packages: a new private `@dxos/pipeline-conversation`,
`@dxos/pipeline-rdf`, `@dxos/echo-memory`, `@dxos/plugin-brain`; stories in `stories-brain`.

## Intent

The call transcript already has a background process that reads each new line. Bring the same mechanism to every
conversation: a Composer channel, an email thread, a synced Discord channel. It extracts RDF facts into the space's
memory, and a companion beside the conversation shows the facts that came from it.

Requested by Rich: enable the pipeline in a chat, "similar to how it is used in the call transcript"; a
companion from plugin-brain showing "RDF facts extracted from the current conversation"; the same mechanism for email;
and a plan (only a plan) for answering or fact checking what people discuss.

## Goals, non-goals, anti-goals

- **Goals:** one input, one extraction path and one store for every message source; edits and deletions change the
  facts; each fact opens the message it came from; one run per message however many people have the chat open.
- **Non-goals now:** building answers or fact checks; moving the call transcript and the agent over (planned below);
  re-reading old facts; back-indexing whole Discord servers, which the crawler already does.
- **Anti-goals:** analyzing a chat nobody opted in; keeping quotes from a message its author deleted; posting into a
  conversation without a person choosing to; a sixth copy of the same loop.

## What exists

Every source except the Discord crawler already ends in the same place: an ECHO **feed of `Message` objects**. What
differs is the code that reads it. There are five implementations of "read messages, extract facts, store them":

| # | Where | Reads | Fact's source | Skips work by | Edits | Deletions |
|---|-------|-------|---------------|---------------|-------|-----------|
| 1 | Call transcript: `plugin-meeting/src/extraction` | feed trigger on EDGE | message URI | hash per message | a line already annotated is not re-read; any other gets a second set of facts | ignored |
| 2 | Agent: `plugin-agent/src/operations/read-source.ts` | feed, on wake | message URI | feed position | not re-read | ignored |
| 3 | Email: `plugin-brain/src/operations/analyze-mailbox.ts` | mailbox feed | RFC message id, not a URI | `created` time, plus a scan of all facts | not re-read | ignored |
| 4 | Discord: `crawler`, `pipeline-discord` | Discord API | `discord:<id>` | crawl position, then hash | not fetched again | ignored |
| 5 | Support: `pipeline-support` | any `Message` | message URI | the caller's feed position | new facts join the old ones | ignored |

Two more things are often confused with these:

- `@dxos/pipeline-transcription` corrects and summarizes speech inside the page. It is specific to audio and stays.
- The document work in [PR 14885](https://github.com/dxos/dxos/pull/14885) is spelling and link checking, held in
  memory. It is not this pipeline, but it brought the Facts companion this design scopes.

**The call transcript's pipeline is the right model.** It is a `Routine` with one feed trigger that runs on EDGE, one
run at a time, found by a foreign key so that asking twice makes one. Fact extraction is an opt-in input there
(`facts: true`), which today only a demo story sets.

### Defects found

1. **An edited message keeps its old facts.** `indexFactsBatch` appends the new ones beside them.
2. **A deleted message keeps its facts and its quotes.** The memory has no way to forget one source.
3. **A feed trigger never sees a deletion.** Its query excludes tombstones, so it cannot fire on `Feed.remove`.
4. **The Facts companion shows the whole space**, whichever object it sits beside.
5. **Email facts cannot be opened**, because their source is not the message's URI.
6. **Discord sync only reads forward**, so an edit or deletion made in Discord never reaches the synced channel. The
   facts follow the channel, and so miss it too. Fixing the sync is separate work.
7. **Batch extraction ignores context.** `ExtractDocument.context` reaches only the System One extractor, so "yes, let's
   do that" in a small batch has nothing to refer to.

## Approaches

| # | Approach | For | Against |
|---|----------|-----|---------|
| A | **One routine per conversation, running a shared `analyze`** (the call transcript's shape, generalized) | one runner on EDGE with nobody online; visible and stoppable as a routine; per-chat opt-in is the routine itself | needs EDGE for more than one person; one routine per chat |
| B | One routine per space, over every message in it | one thing to manage | no per-chat consent; one noisy feed delays the rest; a new kind of trigger over many feeds |
| C | The open chat analyzes itself in the page | no EDGE; simplest | every open device pays for the same message, and two models' answers are stored as two sets of facts; nothing runs when nobody is looking |

**Picked: A.** B removes the per-chat choice. C stores duplicates, because two devices extracting the same message do
not produce identical facts. A story and an offline space run A's routine locally, which is safe with one device.

## Design

![Conversation facts](diagrams/conversation-facts.dx.svg)

### Input

A conversation is a feed, optionally narrowed to one thread. Everything that differs by source sits in a `Profile`.

```ts
/** What is analyzed: a feed of messages, or one thread of it. */
type Conversation = {
  /** The Channel, Thread, Mailbox or Transcript that owns the feed. */
  readonly subject: Obj.Unknown;
  readonly feed: Feed.Feed;
};

/** How one kind of source reads. */
type Profile = {
  readonly kind: 'chat' | 'email' | 'transcript';
  /** The message's text, or undefined to skip it (a reaction, an annotation, an assistant's reply). */
  readonly text: (message: Message.Message) => string | undefined;
  /** The conversation a message belongs to: the channel, or `<mailbox>#<threadId>`. */
  readonly conversation: (subject: Obj.Unknown, message: Message.Message) => string;
  /** Extra guidance for the model, such as "we" in a chat meaning its members. */
  readonly rules: readonly string[];
};
```

- A synced Discord channel is a `Channel`, so it uses `chat` unchanged. A Discord reply sets `threadId`; for a channel
  the conversation is still the channel.
- `text` for `email` drops quoted history and signatures, so a reply does not restate the whole thread's facts.
- The speaker resolves in one place: the sender's contact, else identity, else the one person with that email, else
  the one person with that exact name. An unresolved speaker stays a name.

### Extraction

```ts
/** Reads what changed in a conversation and brings the memory in line with it. */
const analyze: (
  conversation: Conversation,
  options: { profile: Profile; items?: readonly Message.Message[] },
) => Effect.Effect<
  { read: number; facts: number; forgotten: number },
  SemanticIndexError,
  Database.Service | MemoryService | AiService.AiService
>;
```

| Change | What happens |
|--------|--------------|
| New message | extracted with the 8 messages before it in the same conversation as context; facts are kept only when quoted from the new message |
| Edited message | the edit takes a new feed position, so the trigger delivers it; its text hash differs, so its facts are **replaced** in one write |
| Edited to nothing | its facts are forgotten |
| Deleted message | its facts are forgotten on the next run, by comparing the feed's tombstones with the sources the memory holds; the companion hides them at once |
| Unchanged message | its hash matches; no model call |

**A trigger only wakes `analyze`; the memory's hashes decide what is read.** Each run looks at the messages it was given,
the latest 100 messages, and the feed's tombstones, and reads those whose hash differs. So a failed message, or a
deletion made while nothing was running, is picked up by the next run, and local and EDGE runs behave alike. After three
failures a message is recorded as skipped until it is edited, so one bad message cannot stop a chat.

Messages from before the routine was turned on are never read, even when edited, unless **Include earlier messages** was
chosen. The starting time is stored in the trigger's input.

### Storage

Facts stay in the space's memory (`MemoryService`). Two additions:

```ts
// Attribution gains the conversation, stored as `sioc:has_container` on the fact's graph.
conversation: Schema.optional(SourceUri),

// FactQuery gains the matching filter, so a companion asks for one conversation.
conversation: Schema.optional(SourceUri),

// PutOptions gains the sources whose earlier facts this write replaces. With no facts, it forgets them.
replaces: Schema.optional(Schema.Array(SourceUri)),

// PutOptions.read also takes a list, so a batch moves every message's hash in the same write as its facts. The single
// form stays, because these options travel to EDGE.
read: Schema.optional(Schema.Union([ReadCursor, Schema.Array(ReadCursor)])),
```

- **The source is always the message's ECHO URI.** A click on a fact opens that message.
- `replaces` removes the facts, their quotes and their hash in the same write as the new facts, on every replica.
- It also removes the two other copies of a quote: the example kept with a relation first seen in that message, and any
  queued event that carries the fact.
- The memory's rule evaluator can only add facts, so a removal rebuilds it from the remaining ones. That reads the whole
  memory, so removals in one run are written together. An action already taken because of a fact is not undone.
- **Limit:** the memory replicates through an append-only feed. A forgotten quote leaves every query and view, but its
  bytes stay in that feed's history, as a deleted message's do in its own feed.

### Who runs it

The routine's trigger is `remote`, so EDGE runs it once per batch, whoever is online. `concurrency: 1` keeps two runs
from reading the same messages. The routine carries a foreign key of the conversation's object id; if two devices create
one at once, the oldest wins. The call transcript disables the duplicate only when someone next asks for the routine;
here `analyze` also checks, and a duplicate that wakes disables itself and stops.

The routine runs a plugin-brain **operation**, not a user-editable script as in the call transcript: the shared code
is an unpublished package, and one operation updates every chat at once.

**To verify first when building for production:** that EDGE hosts plugin-brain's operation and gives it the space's
memory. The meeting script gets the memory as an optional service there, and other plugins' operations run from remote
triggers, but this pair has not been run, and EDGE's dispatcher is in another repository. The stories do not depend on it.

### Turning it on

The Facts companion of a chat with no routine shows one button, **Extract facts from this chat**, and one line: facts
are visible to everyone in the space, and each new message uses the space's AI budget. Pressing it creates the routine.
The same place turns it off, with a separate choice to forget what was extracted.

- Any member can turn it on or off, since any member can already read and export the chat. The chat shows a small mark
  while it is on, so nobody is analyzed without being able to see it.
- It starts from now. **Include earlier messages** is a second button, with the count.
- A mailbox has one routine for the whole mailbox, since a new thread has nobody to press a button. Beside an email the
  button says **Extract facts from this mailbox**. The mailbox's existing Analyze step runs the same `analyze`, so it and
  the routine skip whatever the other has read.

### Companion

plugin-brain contributes **Facts** to channels, threads and email messages. It queries by `conversation`, follows the
memory as it changes, and groups facts by message, newest first. Selecting a fact opens its message. Beside a document
it stays as it is today: the space's facts.

## Reuse, consolidate, remove

| Piece | Plan |
|-------|------|
| `indexFactsBatch`, `extractTranscriptFacts` | reuse; pass context to the model; replace instead of append |
| `ExtractionRoutine.ensure` | generalize into plugin-routine's `Wire`; plugin-meeting calls it |
| Call transcript's `facts` option | later: becomes `analyze` with the `transcript` profile |
| Agent's `readChat` | later: keeps its wake-ups, calls `analyze` for the reading |
| `runFactPipeline`, `EmailFactPipeline`, `extractFactsUnitStage` | **first PR**: deleted; the `AnalyzeMailbox` operation keeps its key, since saved routines name it, and calls `analyze` with `email` |
| `FactStore`, `FactStoreRegistry` | already deprecated; removed with their last caller above |
| Discord crawler | keep, for indexing whole servers that are not synced into a space |
| `pipeline-transcription`, `pipeline-support` | keep; different jobs |

Each "later" row is its own PR. Email facts stored under RFC message ids are re-extracted, not migrated: reading a
message replaces the facts under its old id too. So the first Analyze after the upgrade reads the whole mailbox once.

## Plan: answers and fact checks (not to be built yet)

**Trigger.** Extraction already marks each statement as a question, a request or a claim, so this adds no model call to
ordinary messages.

- *Question:* nobody has replied to it for 2 minutes in a chat. In email, at once, but only when it is addressed to
  the mailbox's owner.
- *Claim:* only when a stored fact with the same subject and relation has a different value. Never "check everything".
- *On demand:* **Check this** on any message or fact, with no waiting and no threshold.

**Sources, in order.** The space's facts; then its documents, tasks and mail; then the web, only on demand or where the
chat has allowed it. The message itself, and facts extracted from it, never count as evidence.

**Showing it.** The answer appears in the companion under its question, and the companion's tab shows a count. Nothing
is added to the conversation and nobody is notified. A person can **Post to chat**, which sends it under their name
with its sources, or **Dismiss** it.

**Not being wrong.**

1. An answer must cite at least one source, and each citation must contain the quote it claims.
2. With too little evidence nothing is shown. On demand, it says what it looked for and did not find.
3. A conflict is worded as a difference ("Ben said Friday on 12 Dec; this says Monday"), not as a verdict, and prefers
   the newer statement by the same speaker.
4. Hedged statements, opinions and jokes are not checked; extraction already records certainty.

**Not being noisy.** At most one unrequested item per 10 minutes per chat; one item per question, updated in place;
withdrawn when someone answers; two dismissals of the same subject silence it in that chat.

**Built from.** `pipeline-discord`'s question detection and facts-only answers, `pipeline-support`'s evidence threshold
and citations, and the memory's subscriptions, which wake on a question or a conflict. Before it is shown to anyone it is
measured on recorded conversations: of the unrequested items, at least 9 in 10 must be correct and useful.

```ts
type Finding = {
  readonly kind: 'answer' | 'conflict';
  /** The message that asked or claimed. */
  readonly about: string;
  readonly text: string;
  /** Never empty. */
  readonly evidence: readonly { source: string; quote: string }[];
  readonly status: 'open' | 'posted' | 'dismissed' | 'withdrawn';
};
```

## First PR

Both stories run the real routine, trigger, `analyze`, memory and companion. The routine uses a local subscription
trigger, because a feed trigger does not wake in a browser client without EDGE; this one also sees deletions.

1. **`stories/stories-brain/ConversationFacts` → Chat.** A channel with the Facts companion beside it. Press the button,
   type a message, and its facts appear; edit it and they change; delete it and they go. A channel's messages
   have edit and delete in their toolbar.
2. **→ Email.** A mailbox conversation through the same operation with the `email` profile; a second thread in the same
   mailbox shows that the companion is scoped.
3. **→ Live variants** use a real model and are excluded from CI. The defaults use a scripted model that answers from
   fixtures for the seeded lines and with a simple rule for typed ones, so they work offline.

Tests: `analyze` for each row of the change table; `replaces` and `conversation` in the memory, including on a second
replica; routine creation twice; and a story test per story.

The first PR does not include the "later" rows, **Include earlier messages**, forgetting everything, the on/off mark in the chat, or anything from the answers plan.

## Left to the builder

File layout inside `pipeline-conversation`; the companion's visual details within the existing `FactViewer`; how email
quoting is stripped, provided existing helpers are used where there are any; names of translations and test ids.
