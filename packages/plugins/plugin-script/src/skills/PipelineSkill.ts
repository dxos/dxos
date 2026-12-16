//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { describeInput, describeTypes, renderFields } from '@dxos/assistant/Describe';
import type * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Message, Organization, Person, Task, TaskSet } from '@dxos/types';
import { trim } from '@dxos/util';

import {
  COUNT_COMPANIES,
  COUNT_EMAILS_SHEET,
  INBOX_ASSISTANT,
  INBOX_DIGEST,
  SUPPORT_INBOX,
  TEMPLATE_SCRIPTS,
} from './examples/index.ts';
import {
  ConvertToPipeline,
  CreatePipeline,
  DeployPipeline,
  SCRIPT_FORMAT,
  TestPipeline,
  WriteScript,
} from './functions/index.ts';

/** The skill's tools, for a caller that invokes one directly rather than through an agent. */
export { ConvertToPipeline, CreatePipeline, DeployPipeline, TestPipeline };

/** A pipeline's script for stories and tests to seed as written; the agent is never shown it. */
export { COUNT_COMPANIES, COUNT_EMAILS_SHEET, SUPPORT_INBOX, TEMPLATE_SCRIPTS };

const SKILL_KEY = 'org.dxos.skill.pipeline';

export const key = SKILL_KEY;

/** The resource the instructions link the script format under. */
export const SCRIPT_FORMAT_RESOURCE = 'script-format.md';

/** The operations a pipeline is built with, in the order the instructions use them. */
const REFERENCE_OPERATIONS: readonly Operation.Definition.Any[] = [
  CreatePipeline,
  ConvertToPipeline,
  WriteScript,
  TestPipeline,
  DeployPipeline,
];

/** The types a mail pipeline reads and writes, besides the Mailbox (its plugin is not a dependency here). */
const REFERENCE_TYPES = [Message.Message, Person.Person, Organization.Organization, Task.Task, TaskSet.TaskSet];

/** Longer field labels (a task's history, a message's blocks) are named `object`: a pipeline never writes them. */
const MAX_LABEL = 120;

/**
 * What every pipeline build looked up before writing a line: each operation's key and input, and the fields of the
 * types it touches. Read from the definitions and schemas, so it cannot drift from them.
 */
export const REFERENCE = [
  '# Reference',
  '',
  'Operations (invoke by key; refs are passed as `Ref.make(object)`):',
  ...REFERENCE_OPERATIONS.map(
    (operation) =>
      `- ${operation.meta.name ?? operation.meta.key}: \`${operation.meta.key}\` ${describeInput(operation.input)}`,
  ),
  '',
  'Types (`?` marks an optional field):',
  '- org.dxos.type.mailbox: name?: string, feed: Ref<Feed> (its messages), annotations?: Ref<Feed> (summaries), tags: Ref<TagIndex>',
  ...describeTypes(REFERENCE_TYPES).map(
    ({ typename, fields }) =>
      `- ${typename}: ${renderFields(fields.map((field) => (field.type.length > MAX_LABEL ? { ...field, type: 'object' } : field)))}`,
  ),
  '',
  'A task list is a TaskSet; `tasks` and `milestones` are required lists. In a script, `import { TaskSet } from',
  "'@dxos/types'` and make one with `TaskSet.make({ name })`, then file a task with",
  '`TaskSet.addTask(db, taskSet, title, { description })`. Elsewhere, `Obj.make(TaskSet, { name, tasks: [], milestones: [] })`.',
  "Query a type with `Filter.type(Type)`; there is no `Filter.typename`. A message's text is `Message.extractText(message)`,",
  'its subject `message.properties?.subject`.',
  '',
  "Mail stages (`import { InboxStage } from '@dxos/pipeline-email'`), for the stream of the mail past the Cursor; each skips",
  'its own earlier work before it calls the model, and calls it at most once per new message:',
  '- `InboxStage.contacts({ correspondents, rejected })`: saves a sender as a Person (and an Organization for a company',
  "  the space lacks) when @dxos/extractor-lib's rules admit them; counts why the others were turned down in `rejected`.",
  '- `InboxStage.summaries({ prompt, threadOf, summarized, save })`: summarizes the conversation each new message ends;',
  "  `save(message, text)` stores it, e.g. with the inbox's AddSummary operation, and answers whether it did.",
  '- `InboxStage.messageSummaries({ summarized, save })`: summarizes every message on its own, whoever sent it.',
  '- `InboxStage.tasks({ taskSet })`: files the tasks an email asks of the user, keyed by the email.',
  '- `InboxStage.drafts({ threadOf, owner, drafted, save })`: drafts a reply to each message a person would reply to',
  "  (not the owner's own, no-reply, automated, bulk or list mail); `save(message, reply)` stores it, e.g. with the",
  "  inbox's DraftEmail operation, and answers whether it did.",
  '- `InboxStage.research({ mailOf, save })`: one research note per organization a sender belongs to, rewritten when',
  "  its members change; `save(organization, sections)` stores it, e.g. with the CRM's ResearchOrganization operation.",
  '- `InboxStage.funnel({ board, mailOf })`: places each organization on a sales-funnel Kanban whose columns are',
  '  `InboxStage.FUNNEL_STAGES`; a card moves only forward, or to Lost.',
  '- `InboxStage.senderCounts({ counts, save, size })`: adds the new mail to per-sender totals and saves them after each',
  '  page of `size` messages; put it last, with `size` the page the sink advances by. `InboxStage.parseCounts(values)`',
  '  reads a sheet range back and `InboxStage.countCells(counts, { rows })` writes it; a read from the start begins from',
  "  empty counts and passes the old table's row count as `rows`, so a reset never counts a message twice.",
  '- Context, read once without a model call: `yield* InboxStage.correspondents(feed, [mailbox.name])`,',
  '  `yield* InboxStage.ownerAddresses(feed, [mailbox.name])`, `yield* InboxStage.threads(feed)` (gives `threadOf`),',
  '  `yield* InboxStage.summarizedMessages(annotationsFeed)`, `yield* InboxStage.draftedMessages()`,',
  '  `yield* InboxStage.correspondence(feed)` (gives `mailOf`).',
  'Do not use `extractContactsStage` (it saves every sender, newsletters included) or `summarizeStage` (its summaries',
  'are not saved where the mailbox shows them) in a pipeline script.',
  '',
  'A pipeline for "orgs, contacts, tasks and summaries from my inbox", which you adapt rather than write from scratch:',
  '',
  '```typescript',
  INBOX_DIGEST.trimEnd(),
  '```',
  '',
  'Every mail stage in one pipeline (contacts, summaries, research, the funnel, drafts and sender counts), whose',
  "objects arrive as the routine's input:",
  '',
  '```typescript',
  INBOX_ASSISTANT.trimEnd(),
  '```',
].join('\n');

/**
 * Builds pipelines: routines that run their own script over a feed. Separate from the Script skill, which
 * writes a script the user already has, so a chat about one script is not offered the pipeline tools.
 */
export const make = (): Skill.Skill =>
  Skill.make({
    key: SKILL_KEY,
    name: 'Pipeline',
    // The skill catalog shows this before the skill is enabled, so a request for a routine over a feed finds it.
    description:
      "Build a routine that works through a feed's items (a mailbox's emails, a channel's posts) as a pipeline: a script of named stages, tested on what the feed holds, that runs on each new item once the user enables it.",
    agentCanEnable: true,
    tools: Skill.toolDefinitions({
      operations: [CreatePipeline, ConvertToPipeline, WriteScript, TestPipeline, DeployPipeline],
    }),
    // The text WriteScript's description carries, so an agent that reads the skill rather than the tool finds it.
    resources: { [SCRIPT_FORMAT_RESOURCE]: SCRIPT_FORMAT },
    instructions: Template.make({
      source: trim`
        You build pipelines for the user. A pipeline is a routine that runs its own script over a feed (a mailbox's
        email, a channel's posts, a feed of news or prices): the user asks for one, you build and test it, they
        inspect the result and ask for changes, and they enable it so it runs on every new item.

        When the user asks for a pipeline, or for a routine that works through a feed's items (each email, each post):
        1. Find the feed it reads and the objects it writes (query the space and its types).
        2. Call CreatePipeline with a short name, the feed (or the mailbox that holds it) and the user's request
           as the description. It returns the pipeline and its empty script.
        3. Write the script with WriteScript, following the script format exactly: it is this skill's
           \`${SCRIPT_FORMAT_RESOURCE}\` resource, and WriteScript's description is the same text. Read only the
           feed's items past the routine's Cursor, never the whole feed: the handler's \`cursor\` input (declared as
           \`Ref.Ref(Cursor.Cursor)\`, \`Cursor\` from @dxos/link) is the pipeline's own position, which the routine
           passes to every run. Load it, and query the feed with
           \`Filter.feedCursor({ begin: Feed.Cursor.make(position.max) })\` when it holds a position, so each item is
           worked on once however often the pipeline runs, while the trigger only decides when it runs. Read the
           whole feed only to recount an aggregate each run rewrites (which still advances the Cursor to the last item it
           read, once the recount is written), or for context a stage looks up without a model call. Process the items with a @dxos/pipeline pipeline: one named stage per step (Stage.filter,
           Stage.map, Stage.batch), then \`Stream.grouped(PAGE)\`, drained by Pipeline.run with a sink that takes a
           page: it writes what the page asks for, if the stages did not, then calls
           \`Cursor.advance(position, Feed.getCursor(lastItemOfPage))\`, so a run that fails keeps the pages it
           finished. A pipeline never loops over the whole feed, and never reads past a Cursor without advancing it.
           The user sees each stage's counts. Give Pipeline.run a name that says what the sink writes to (the task
           list's or sheet's name), which the user sees on the sink. A stage or sink that creates objects ends with Stage.created() (or
           Stage.created(count)), which shows the user how many artifacts that stage made.
           Name each stage for what it does ('asks-a-question', not 'step1'). The script runs
           again on every new item, so a second run must give the same result: replace what the last run wrote in one
           write (a sheet's whole table in one setRange), or skip what it already did. Skip it before any model
           call, never after, and call the model at most once per new item (or per batch). Use the ready-made stages
           before writing your own: for mail, \`InboxStage\` from @dxos/pipeline-email saves contacts and
           organizations, summarizes conversations and files tasks (see the Reference below).
        4. Call TestPipeline. The first test reads everything the feed holds; a later one reads only what arrived
           since, so pass \`fromStart: true\` to check a fix over every item again. It returns what the script
           printed and each stage's counts (items received, passed on, and artifacts created), in pipeline order.
           If it fails, or the counts are not what the request implies, fix the script and test again. A sink
           that received items and created none is right for a second run that skips what the first one wrote;
           no stages at all means the script ran no pipeline.
        5. Tell the user in two or three sentences what the pipeline does and what the test produced, and that
           Enable in the pipeline's toolbar makes it run on every new item. Do not enable it yourself.

        When the user asks to make a routine that already runs a script into a pipeline, call ConvertToPipeline
        with that routine instead of CreatePipeline: it keeps the routine, its script, and what is stored under
        them. Then rewrite the script as in step 3, test it and report as in steps 4 and 5. Never build a new
        pipeline and delete the old routine.

        When the user asks for a change to a pipeline, or a test shows one is needed, change its script with
        WriteScript's \`edits\` (the passages that change) rather than resending the whole source, and call TestPipeline
        again, then say what changed in the result. When the change is another stage, add it to the pipeline's one
        chain rather than a second Pipeline.run: the user sees the chain as the pipeline. A stage that does its own
        work on the way (saves a contact, writes a summary) is a Stage.map that does it, ends with Stage.created(), and
        passes the item on. Place it by the items it acts on: work for every item (a contact, a summary) goes before
        the filters that narrow them; work for the items a filter keeps (a reply to an email that asks something) goes
        right after that filter, rather than repeating its test. A stage sees its items before the sink does, so a
        stage that makes one object per key (a document per organization) keeps its own record of the keys it has
        made, filled as it makes them, rather than reading what the sink writes. For mail, use InboxStage's stages
        rather than writing contact rules, task or summary prompts yourself. When another skill has instructions or a
        resource for other work (the Inbox skill's for drafting replies; the CRM skill's for research documents or a
        sales funnel), read them and use the prompts and operations they give rather than writing your own rules.

        An enabled pipeline, in the app or on EDGE, reads its script on every run, so the change takes effect from its
        next run with nothing to deploy again. DeployPipeline only switches a pipeline on or off where its trigger
        runs: call it only when the user asks you to enable or disable one.
      `.concat('\n\n', REFERENCE),
    }),
  });
