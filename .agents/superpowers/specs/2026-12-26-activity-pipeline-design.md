# Activity pipeline: names, facts and web research beside anything you work on — design

Status: **draft 2026-12-26, for Rich to approve.** Four choices are Rich's; they are listed under
[Decisions needed](#decisions-needed) with a recommendation each, and the text below assumes the recommendations.

Builds on [conversation facts](2026-12-24-conversation-facts-design.md) (PRs
[14894](https://github.com/dxos/dxos/pull/14894) to [14920](https://github.com/dxos/dxos/pull/14920)) and on section
5.1 of the [agent activity audit](../../projects/agent-activity/AUDIT.md).

## Intent

Requested by Rich: "a generic capability (pipeline) to do background processing based on activity in the main article
(e.g., document, outline, transcript); the pipeline should do entity extraction, fact extraction and web searches,
displaying results in a companion."

While someone writes or talks, Composer reads what is new, finds the names and facts in it, looks up what is worth
looking up, and shows the results beside the article. Nothing is written into the article.

## Goals, non-goals, anti-goals

- **Goals:** one pipeline for documents, outlines, transcripts, chats and email; a plugin can add a step without
  changing the others; an edit or deletion changes the results; unchanged text is never sent to a model twice.
- **Non-goals now:** editing the article; answering questions in the article; fact checks; notifications; user-written
  steps (script routines already cover those).
- **Anti-goals:** reading anything nobody turned on; sending article text to a search engine; mixing what a web page
  says with what people in the space said; a sixth copy of the extraction loop.

## What exists

| Source | Names | Facts | Web | Runs | Shown in |
| --- | --- | --- | --- | --- | --- |
| Chat, email | contacts matched, others taken from facts | yes | no | routine, on EDGE or this device | Facts, Pipeline (chat only) |
| Call transcript | matched or picked by a small model, stored as annotations | off by default | when Kai is asked | script routine on EDGE | the transcript |
| Document | link suggestions while typing | shown for the whole space, never read from the document | no | this device, 750 ms after typing, for spelling | the editor, Facts |
| Outline | no | no | no | no | none |

`analyze()` in `@dxos/pipeline-conversation` is the best base. It decides what to read by comparing a hash per item with
the memory's record, so a run can be repeated or started from anywhere. It only reads feeds of `Message` objects.

A generic runner for steps on any object was written on 2026-12-24 and is not merged (`refs/saved/agent-activity-stack`,
commit `f1d5c0d37e1`). dmaretskyi's review agreed with the direction and asked that a step be an ECHO type.

### Constraint that shapes this: a document cannot wake EDGE today

- EDGE matches a subscription trigger by the changed object's **type** and space, and ignores an id filter
  (`subscriptionMatchesChange` in EDGE's `trigger-loader.ts`). A trigger on one document's text would run for every text
  edit in the space.
- `Trigger.specSubscription` accepts a `delay`, and neither EDGE nor the local dispatcher reads it. Each saved edit would
  start a run.
- A local subscription trigger runs on every device that has the space open, so each would pay for the same paragraph.

## Approaches

| # | Approach | For | Against |
| --- | --- | --- | --- |
| A | **One runner with contributed steps, and a reader per kind of source** | one loop, one switch, one companion; a new source is a reader, a new step is a step | the conversation code must be generalized first |
| B | A routine per source and feature, as today | nothing to refactor | a sixth loop; each source gets its own switch, cursor and companion |
| C | An agent session watches the article and uses tools | flexible; web search already works there | a model turn for every pause in typing; results vary from run to run; no record of what was read |

**Recommended: A.** The parts exist and are tested; they need one contract. C stays the right tool for a question someone
asks, and it can read this pipeline's results.

## Design

![Activity pipeline](diagrams/activity-pipeline.dx.svg)

### Reader: what is new in an object

A reader turns an object into items. It is the only code that knows the kind of source.

```ts
type Item = {
  /** Where its facts come from; also what is forgotten when it goes. */
  readonly source: Fact.SourceUri;
  readonly text: string;
  /** Shown to the model, never read for facts: earlier messages, the heading, the parent items. */
  readonly context?: string;
  readonly author?: Speaker;
  readonly date?: string;
};

type Reader = {
  readonly accepts: (subject: Obj.Unknown) => boolean;
  /** Everything the object says now, in order. */
  readonly items: (subject: Obj.Unknown) => Effect.Effect<readonly Item[], ReadError, Database.Service>;
};
```

| Source | Item | `source` | Context |
| --- | --- | --- | --- |
| Chat, email | message, as today | message URI | the 8 messages before it |
| Transcript | utterance, with its correction applied | URI of its entry | the 5 lines before it |
| Document | paragraph, list or table under a heading | `<document URI>#<hash of its text>` | title and headings above it |
| Outline | item | `<outline URI>#<hash of its text and parents>` | the items above it in the tree |

A paragraph has no id, so its text is its identity:

- Editing a paragraph makes a new item, and the old one is gone.
- Moving a paragraph costs nothing, and neither does renaming the heading above it or ticking an outline item.
- Two equal paragraphs are one item.

The object's URI is stored as the facts' `conversation`, which already exists and already filters a query.

### Forgetting

**A missing paragraph does not prove that it was removed.** Facts sync separately from the document, so a device with an
older copy of the text would forget what another device has just read. Hence:

- A run forgets a paragraph's facts only when **this device saw the edit** that removed it. It forgets them before it calls
  the model, as chats do, so an outage cannot keep them.
- The companion hides any fact whose paragraph is not in the text it shows. This needs no write and is right at once.
- Chats, email and transcripts keep the explicit rule they have: a deleted or emptied message is forgotten.
- Deleting the article forgets everything stored under its URI. As with deleted messages, a lookup does this first, so the
  assistant never answers from a deleted document.
- **Limit:** when the app is killed before the run that follows an edit, or an agent removes the text, the assistant can
  still find the old facts although the companion hides them. **Clear and read again** in the companion's menu fixes that.

### What counts as read

As for chats, the memory keeps a hash for each item that a model has answered for, also when it found no facts. An item
that fails is tried on later runs, three times in all; an unavailable service does not count. A reply that cannot be parsed
counts as a failure. Today it counts as "no facts" and is never retried.

A paragraph has no author, and its date is when it was read. A statement about "I" or "we" in one is skipped, since nobody
is known to have said it.

Code blocks, URLs and quoted email are not read. A rich text document is read through its markdown view.

### Steps

A step is an operation that a plugin describes. The description is an ECHO object, as dmaretskyi asked, contributed to the
app's registry as skills are. It is not copied into each space.

```ts
class Processor extends Type.makeObject<Processor>(DXN.make('org.dxos.type.processor', '0.1.0'))(
  Schema.Struct({
    key: Schema.String,
    name: Schema.String,
    /** Typenames it can read. */
    subjects: Schema.Array(Schema.String),
    /** `model` and `web` each need their own consent. */
    cost: Schema.Literals(['free', 'model', 'web']),
    /** Keys it runs after; one whose plugin is missing is ignored. */
    after: Schema.optional(Schema.Array(Schema.String)),
    /** Takes `{ subject, items? }` and returns `{ status: 'completed' | 'skipped', reason? }`. */
    operation: Ref.Ref(Operation.PersistentOperation),
  }),
) {}
```

A step looks up its own settings, such as the model or the user's addresses. `items` limits a run to some paragraphs. A step
that covers several subjects loops inside its operation.

| Step | Cost | Does | Writes |
| --- | --- | --- | --- |
| **Facts** | model | one request per batch returns the facts, and every person, organization, place and event named | facts, and a `mentions` fact from the article to each name |
| **Web research** | web | looks up names that are new to the article | findings |

**Names is not a step.** The companion matches the space's people and organizations in the text as it draws, with no model
and nothing stored. Once Facts is on, the names it found are added to that list.

- Today's extraction returns facts only, so its schema and prompt gain a `names` list: label, kind and quote.
- `mentions` is an ordinary fact with a predicate that exists, so it is forgotten with its paragraph and needs no new
  storage. The Facts list hides it. Names that are not contacts are grouped by kind and label.
- A name is linked to a contact by the rules chats use now (`makeEntityFinder`). No contact is created.
- The runner orders steps by `after`, runs one at a time, and lets the rest go on when one fails. This is the saved
  runner with its per-run options and closure replaced by the contract above. `MailboxProcessor` passes such options, so its
  steps move over last.

### Web research

1. **Pick topics** from the `mentions` this article has, with no model: an organization, place, event or person that is not a
   contact and that this article has not looked up yet, the most mentioned first.
2. **Write the query** from the topic's name, its kind and at most one related name. Text from the article is never in it.
   The companion shows each query.
3. **Search** with the model provider's web search tool that Kai uses, in one request per topic.
4. **Keep a finding** only when it cites at least one page. Otherwise record that nothing was found, so it is not retried.

Limits: 3 topics a run and 20 a day for each article; a topic is looked up once unless someone presses **Search again**.

```ts
/** Stored in the space as a child of the article's settings object, so deleting the article deletes it. */
type Finding = {
  readonly topic: { label: string; kind: Fact.EntityKind };
  readonly query: string;
  readonly summary: string;
  /** Empty only when nothing was found. */
  readonly pages: readonly { url: string; title: string }[];
  readonly searchedAt: string;
  readonly dismissed?: boolean;
};
```

A finding belongs to its topic, not to a paragraph: it stays through edits, and is hidden while nothing in the article
mentions the topic.

Findings are not facts in the space's memory. The assistant answers from that memory, and a web page's claim there would
look like something a colleague said.

**Limits of what exists:** the search tool is Anthropic's, so with another provider the step reports "not available". The only
plain request found that uses it is a manual test, so trying one is the first thing to do when building. Questions asked in
the text are not topics yet: the extraction drops them, and answering them belongs with the planned answers work.

### When it runs

| Source | Woken by | Runs on |
| --- | --- | --- |
| Chat, email, transcript | the routine's feed trigger, as today | EDGE once for everyone; this device without EDGE |
| Document, outline | the person typing: after 5 s without a keystroke, and at most every 30 s | the device that made the edit |
| Any | opening the article, when something in it is unread | the device that opened it |

- A run after typing reads only the paragraphs edited **on this device**, so two people writing together do not each pay for
  the other's text. Opening the article reads everything unread.
- Closing the app loses nothing: unread text has no hash in the memory, so the next opening reads it.
- **Limit:** two devices that have not synced, one of them offline for example, can both read a paragraph, and both sets of
  facts then stay. The next run that sees two readings of one paragraph keeps the newer. Until then the companion shows equal
  facts once. The extra model cost remains.
- **Limit:** edits made by an agent or on EDGE are read at the next opening.
- Later, once EDGE matches by id and honours `delay`, a document moves to a routine with no change to readers or steps.

### Turning it on

One settings object per article, a child of it, holds which steps are on and since when. For email the owner is the mailbox,
as today. If two devices each create one, the oldest wins, as with routines. The companion shows a switch per step:

- **Facts** is off until someone turns it on, with today's notice: everyone in the space sees the results, and reading uses
  the space's AI budget. For a document or outline it reads the whole text, and says how long that is. A chat still starts
  from now.
- **Web research** is off until someone turns it on separately: "Names and topics from this article are sent to a web
  search." It needs Facts.

Names need no switch: they use no model and send nothing. Turning a step off keeps its results. An existing chat routine
keeps working: its enabled state is read as Facts being on.

### Companion

One tab, **Insights**, replaces Facts and Pipeline beside an article. plugin-brain provides it.

```text
┌ Insights │ Pipeline ──────────────── ⚙ ┐
│ Names                                  │
│  ◉ Priya Nair      contact   4 facts   │
│  ▣ Okapi           org       2 facts   │
│ Facts                                  │
│  Priya ─ works at ─ Okapi              │
│  Okapi ─ based in ─ Lisbon             │
│ Web                                    │
│  Okapi · “Okapi Lisbon company”        │
│  Two-line summary of what was found.   │
│  okapi.example · news.example       ✕  │
├────────────────────────────────────────┤
│ Read 12 of 12 · 2 searches · $0.01     │
└────────────────────────────────────────┘
```

- **This article / Space** switches what is listed. Beside a document, Facts lists the whole space's today, so
  that view stays, and it opens first until the document has been read. Afterwards the article's own does.
- Selecting a name filters the facts and findings to it. Selecting a fact scrolls the article to its quote.
- **Pipeline** is today's Pipeline and Stats views, with one box per step. A run on EDGE leaves no record yet, so there it
  shows no cost.
- The gear opens the switches. A step that is off shows one line and its switch in place of results.
- While a run is going the status line says which step is working. This comes from the run's live trace; no "running"
  state is stored, so nothing stays stuck when a device closes.

## Reuse, change, remove

| Piece | Plan |
| --- | --- |
| `analyze()` | split into the chat reader and a shared `read(subject, items)`; its tests stay as they are |
| `forgetDeleted()` | also covers deleted articles |
| Saved runner (`f1d5c0d37e1`) | bring back the ordering, failure and progress code, with the new contract |
| Facts and Pipeline companions | merged into Insights; the space-wide Pipeline and Memory panels stay |
| `ConversationRun` | records per step rather than for three fixed stages |
| Transcript's `EntityStage.facts` | later: replaced by the transcript reader; `EntityStage.annotate` stays, since it draws the links in the transcript |
| `MailboxProcessor` | later: becomes `Processor` |
| Document proofing | stays: spelling and link suggestions are for the writer, at once, and are not stored |

## Order of work

Each row is one pull request that can ship alone.

| # | Pull request | Story in `stories-brain` › `Insights` |
| --- | --- | --- |
| 1 | The shared `read`; document and outline readers; the settings object with the Facts switch; the Insights companion with Names and Facts | Document, Outline, Chat |
| 2 | `Processor` and the runner; Facts becomes the first step | the same stories |
| 3 | Web research and findings | Document with Web, on a scripted search; a Live variant with a real one |
| 4 | Transcript reader | Transcript |
| 5 | Mailboxes move to `Processor` | existing mailbox stories |

Tests for 1: each row of the reader table for a new, edited, moved and removed item; a second run that makes no model
call; a device with an older copy of the text forgets nothing; two memories that sync after each read a paragraph end with
one set of facts; a deleted article's facts are gone from a lookup. For 3: no article text in a query; both limits; a finding with
no page is not shown; a dismissed one stays dismissed.

**To verify first, before the pull request that needs it:**

1. The web search tool in a plain model request (3).
2. That EDGE can find a `Processor` in its registry and run its operation (2). Until then EDGE keeps running today's `AnalyzeConversation`.
3. That `mentions` facts do not crowd out others in the assistant's lookups, which return at most 50 rows (1).

## Decisions needed

1. **Where a document is read.** *Recommended: the device where someone types.* The alternative is EDGE, which also covers
   edits made while nobody has it open, but needs changes in the EDGE repository first.
2. **Whether web research searches by itself.** *Recommended: yes, once its own switch is on.* The alternative is that it
   lists topics and each waits for a click: nothing is sent unseen, but there is less in the companion when you look.
3. **Where web results are kept.** *Recommended: apart from the space's facts.* The alternative is storing them as facts
   marked with their page, so the assistant can use them, at the risk of repeating a page as if a colleague had said it.
4. **One companion or several.** *Recommended: one Insights tab.* The alternative keeps Facts and Pipeline and adds Web.

## Left to the builder

File layout; how an editor reports that someone typed, provided documents and outlines share it; how long paragraphs are
split; names of translations and test ids; the companion's visual details within existing primitives.
