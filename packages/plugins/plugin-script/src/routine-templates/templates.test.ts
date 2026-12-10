//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { type TestContext, describe, test } from 'vitest';

import { AiService } from '@dxos/ai';
import { LanguageModelFixture, TestAiService } from '@dxos/ai/testing';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Feed, Filter, Obj, Ref, Tag } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { TestContextService } from '@dxos/effect/testing';
import { Cursor } from '@dxos/link';
import { Source } from '@dxos/pipeline';
import { InboxStage } from '@dxos/pipeline-email';
import * as CrmOperationHandlers from '@dxos/plugin-crm/CrmOperationHandlers';
import * as InboxOperationHandlerSet from '@dxos/plugin-inbox/InboxOperationHandlerSet';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as Kanban from '@dxos/plugin-kanban/Kanban';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import * as Wire from '@dxos/plugin-routine/Wire';
import * as Sheet from '@dxos/plugin-sheet/Sheet';
import * as SheetOperation from '@dxos/plugin-sheet/SheetOperation';
import * as SheetOperationHandlers from '@dxos/plugin-sheet/SheetOperationHandlers';
import { TagIndex, Text } from '@dxos/schema';
import { DraftMessage, Message, Organization, Person, ProfileOf } from '@dxos/types';

import { INBOX_CONTACTS } from '../skills/examples/index.ts';
import { PipelineTestLayer, type RunResult, registerOperations, runPipeline } from '../testing/pipeline.ts';
import * as Templates from './index.ts';
import { makeMailboxPipeline } from './mailbox-pipeline.ts';

//
// Each template scaffolds a routine as the create flow does, runs it over a small mailbox, runs it again, and runs it
// once more after new mail. Model turns replay from recordings; regenerate them with `DX_UPDATE_MODEL_FIXTURES=1`
// (and `DX_EDGE_AI_URL=http://localhost:8787/ai` for a local EDGE), running the whole file.
//

const OWNER = 'me@acme.example';
const ada = { name: 'Ada Lovelace', email: 'ada@lumen.example' };
const ben = { name: 'Ben Hart', email: 'ben@lumen.example' };
const me = { name: 'Me', email: OWNER };

const mail = (
  from: { name: string; email: string },
  to: string,
  created: string,
  threadId: string,
  subject: string,
  text: string,
  properties: Record<string, unknown> = {},
) =>
  Message.make({
    created,
    threadId,
    sender: from,
    properties: { subject, to, ...properties },
    blocks: [{ _tag: 'text', text }],
  });

/** The owner offers Lumen a pilot and Ada asks for pricing; a newsletter writes. */
const firstMail = () => [
  mail(
    me,
    ada.email,
    '2026-11-02T09:00:00Z',
    'pilot',
    'Analytics pilot',
    'Hi Ada, following our call: would a four-week pilot of the analytics dashboard work for your team?',
  ),
  mail(
    ada,
    OWNER,
    '2026-11-03T10:00:00Z',
    'pilot',
    'Re: Analytics pilot',
    'Yes, we would like to run the pilot with 20 seats. Could you send pricing by Friday so I can get budget approval?',
  ),
  mail(
    { name: 'Weekly Digest', email: 'noreply@news.example' },
    OWNER,
    '2026-11-05T08:00:00Z',
    'digest',
    'Your weekly digest',
    'Top stories this week. Unsubscribe at any time.',
    { listUnsubscribe: '<mailto:unsubscribe@news.example>' },
  ),
];

/** Ben, also at Lumen, writes later. */
const laterMail = () => [
  mail(
    ben,
    OWNER,
    '2026-11-06T12:00:00Z',
    'kickoff',
    'Kickoff',
    'Hi, I will run the pilot on our side. Can we set the kickoff for Monday at 10?',
  ),
];

const TYPES = [
  Cursor.Cursor,
  Feed.Feed,
  Kanban.Kanban,
  Mailbox.Mailbox,
  Markdown.Document,
  Message.Message,
  Organization.Organization,
  Person.Person,
  ProfileOf.ProfileOf,
  Routine.Routine,
  Script.Script,
  Sheet.Sheet,
  Tag.Tag,
  TagIndex.TagIndex,
  Text.Text,
  Trigger.Trigger,
];

const HANDLERS = OperationHandlerSet.merge(
  InboxOperationHandlerSet.handlers,
  SheetOperationHandlers.handlers,
  CrmOperationHandlers.handlers,
);

const timeout = LanguageModelFixture.isUpdateEnabled() ? 600_000 : 120_000;

/** Runs `body` in a space with the operations the scripts call, against the recorded model, counting its calls. */
/** What a test body runs with: the space, its operations and the process that runs a script. */
type Space = Layer.Success<ReturnType<typeof PipelineTestLayer>>;

const inSpace = (ctx: TestContext, body: (calls: { count: number }) => Effect.Effect<void, unknown, Space>) => {
  const calls = { count: 0 };
  const ai = Layer.effect(
    AiService.AiService,
    Effect.map(AiService.tag, (service) => ({
      ...service,
      languageModel: (...args: Parameters<AiService.Service['languageModel']>) => {
        calls.count++;
        return service.languageModel(...args);
      },
    })),
  ).pipe(
    Layer.provide(TestAiService({ preset: 'edge-local' })),
    Layer.provide(Layer.succeed(TestContextService, ctx)),
    Layer.orDie,
  );
  return EffectEx.runPromise(
    Effect.gen(function* () {
      yield* registerOperations(HANDLERS);
      yield* body(calls);
    }).pipe(Effect.provide(PipelineTestLayer({ types: TYPES, handlers: HANDLERS, ai }))),
  );
};

/** A mailbox named after its owner, holding the first mail. */
const makeMailbox = Effect.gen(function* () {
  const mailbox = yield* Database.add(Mailbox.make({ name: OWNER }));
  yield* Feed.append(yield* Database.load(mailbox.feed), firstMail());
  yield* Database.flush({ indexes: true });
  return mailbox;
});

/** Scaffolds `template` and saves the routine as the create flow does: the routine, then its position Cursor. */
const create = (template: typeof Templates.senderCounts, input: Record<string, unknown>) =>
  Effect.gen(function* () {
    const routine = yield* Database.add(yield* template.scaffold({ input }));
    yield* Wire.ensurePipelineCursor(routine);
    return routine;
  });

/** Runs the routine and fails the test with the script's output when the run failed. */
const run = (routine: Routine.Routine) =>
  Effect.gen(function* () {
    const result: RunResult = yield* runPipeline(routine);
    if (result.error !== undefined) {
      return yield* Effect.die(new Error(`${result.error}\n${result.output}`));
    }
    yield* Database.flush({ indexes: true });
    return result;
  });

const appendLater = (mailbox: Mailbox.Mailbox) =>
  Effect.gen(function* () {
    yield* Feed.append(yield* Database.load(mailbox.feed), laterMail());
    yield* Database.flush({ indexes: true });
  });

/** How many new messages the run read: what reached its first stage. */
const readCount = (result: RunResult) => result.stages[0]?.received ?? 0;

/** The counts the sheet holds, read back through its Get range, as the script reads them. */
const sheetCounts = (sheet: Sheet.Sheet) =>
  Operation.invoke(
    SheetOperation.GetValues,
    { sheet: Ref.make(sheet) },
    { spaceId: Obj.getDatabase(sheet)?.spaceId },
  ).pipe(Effect.map(({ values }) => InboxStage.parseCounts(values)));

const drafts = Effect.map(Database.query(Filter.type(Message.Message)).run, (messages) =>
  messages.filter(DraftMessage.instanceOf),
);

describe('mailbox pipeline templates', { tags: ['model-fixture'], timeout }, () => {
  test('Sender counts: totals per sender in a sheet it creates, counting each message once', async (ctx) => {
    await inSpace(ctx, (calls) =>
      Effect.gen(function* () {
        const mailbox = yield* makeMailbox;
        const routine = yield* create(Templates.senderCounts, { mailbox: Ref.make(mailbox) });
        const [sheet] = yield* Database.query(Filter.type(Sheet.Sheet)).run;
        ctx.expect(sheet.name).toBe('Sender counts');

        ctx.expect(readCount(yield* run(routine))).toBe(3);
        ctx.expect(yield* sheetCounts(sheet)).toEqual({ [OWNER]: 1, [ada.email]: 1, 'noreply@news.example': 1 });

        ctx.expect(readCount(yield* run(routine))).toBe(0);
        ctx.expect(yield* sheetCounts(sheet)).toEqual({ [OWNER]: 1, [ada.email]: 1, 'noreply@news.example': 1 });

        yield* appendLater(mailbox);
        ctx.expect(readCount(yield* run(routine))).toBe(1);
        ctx
          .expect(yield* sheetCounts(sheet))
          .toEqual({ [OWNER]: 1, [ada.email]: 1, [ben.email]: 1, 'noreply@news.example': 1 });
        ctx.expect(calls.count).toBe(0);
      }),
    );
  });

  test('Contacts from mail: the correspondent and their organization, once', async (ctx) => {
    await inSpace(ctx, () =>
      Effect.gen(function* () {
        const mailbox = yield* makeMailbox;
        const routine = yield* create(Templates.inboxContacts, { mailbox: Ref.make(mailbox) });

        yield* run(routine);
        const emails = () =>
          Effect.map(Database.query(Filter.type(Person.Person)).run, (people) =>
            people.map((person) => person.emails?.[0]?.value).toSorted(),
          );
        ctx.expect(yield* emails()).toEqual([ada.email]);
        ctx
          .expect(
            (yield* Database.query(Filter.type(Organization.Organization)).run).map(
              (organization) => organization.name,
            ),
          )
          .toHaveLength(1);

        ctx.expect(readCount(yield* run(routine))).toBe(0);
        ctx.expect(yield* emails()).toEqual([ada.email]);

        // Ben writes from Lumen, an organization the space now knows, so he is a contact too, at the same Lumen.
        yield* appendLater(mailbox);
        ctx.expect(readCount(yield* run(routine))).toBe(1);
        ctx.expect(yield* emails()).toEqual([ada.email, ben.email]);
        ctx.expect(yield* Database.query(Filter.type(Organization.Organization)).run).toHaveLength(1);
      }),
    );
  });

  test('Summarize every message: one summary per message, the newsletter and the owner’s own mail included', async (ctx) => {
    await inSpace(ctx, (calls) =>
      Effect.gen(function* () {
        const mailbox = yield* makeMailbox;
        const routine = yield* create(Templates.summarizeMessages, { mailbox: Ref.make(mailbox) });
        const summaries = () =>
          Effect.gen(function* () {
            const reloaded = yield* Database.load(Ref.make(mailbox));
            const annotations = reloaded.annotations ? yield* Database.load(reloaded.annotations) : undefined;
            return annotations === undefined
              ? []
              : (yield* Feed.query(annotations, Filter.type(Message.Message)).run).filter(
                  (annotation) => Mailbox.getSummaryText(annotation) !== undefined,
                );
          });

        ctx.expect(readCount(yield* run(routine))).toBe(3);
        ctx.expect(calls.count).toBe(3);
        ctx.expect(yield* summaries()).toHaveLength(3);

        ctx.expect(readCount(yield* run(routine))).toBe(0);
        ctx.expect(calls.count).toBe(3);
        ctx.expect(yield* summaries()).toHaveLength(3);

        yield* appendLater(mailbox);
        ctx.expect(readCount(yield* run(routine))).toBe(1);
        ctx.expect(calls.count).toBe(4);
        ctx.expect(yield* summaries()).toHaveLength(4);
      }),
    );
  });

  test('Draft replies: a draft for the person who asked, none for the newsletter or the owner’s mail', async (ctx) => {
    await inSpace(ctx, (calls) =>
      Effect.gen(function* () {
        const mailbox = yield* makeMailbox;
        const routine = yield* create(Templates.draftReplies, { mailbox: Ref.make(mailbox) });

        // Only Ada's question reaches the model.
        ctx.expect(readCount(yield* run(routine))).toBe(3);
        ctx.expect(calls.count).toBe(1);
        const first = yield* drafts;
        ctx.expect(first).toHaveLength(1);
        ctx.expect(Message.extractText(first[0]).length).toBeGreaterThan(0);

        ctx.expect(readCount(yield* run(routine))).toBe(0);
        ctx.expect(calls.count).toBe(1);
        ctx.expect(yield* drafts).toHaveLength(1);

        yield* appendLater(mailbox);
        ctx.expect(readCount(yield* run(routine))).toBe(1);
        ctx.expect(calls.count).toBe(2);
        ctx.expect(yield* drafts).toHaveLength(2);
      }),
    );
  });

  test('Organization research: one document for Lumen, rewritten in place when Lumen writes again', async (ctx) => {
    await inSpace(ctx, (calls) =>
      Effect.gen(function* () {
        const mailbox = yield* makeMailbox;
        const routine = yield* create(Templates.organizationResearch, { mailbox: Ref.make(mailbox) });

        yield* run(routine);
        ctx.expect(calls.count).toBe(1);
        ctx.expect(yield* Database.query(Filter.type(Markdown.Document)).run).toHaveLength(1);

        ctx.expect(readCount(yield* run(routine))).toBe(0);
        ctx.expect(calls.count).toBe(1);

        // Ben joins Lumen's contacts, so Lumen is researched again, into the same document.
        yield* appendLater(mailbox);
        ctx.expect(readCount(yield* run(routine))).toBe(1);
        ctx.expect(calls.count).toBe(2);
        ctx.expect(yield* Database.query(Filter.type(Markdown.Document)).run).toHaveLength(1);
      }),
    );
  });

  test('Sales funnel: Lumen on a board it creates, past Lead, and one card however often it runs', async (ctx) => {
    await inSpace(ctx, (calls) =>
      Effect.gen(function* () {
        const mailbox = yield* makeMailbox;
        const routine = yield* create(Templates.salesFunnel, { mailbox: Ref.make(mailbox) });
        const [board] = yield* Database.query(Filter.type(Kanban.Kanban)).run;
        ctx.expect(board.name).toBe('Sales funnel');
        ctx.expect(board.arrangement.order).toEqual([...InboxStage.FUNNEL_STAGES]);
        const cards = () => (board.spec.kind === 'items' ? board.spec.items.length : 0);

        yield* run(routine);
        ctx.expect(calls.count).toBe(1);
        ctx.expect(cards()).toBe(1);
        const [lumen] = yield* Database.query(Filter.type(Organization.Organization)).run;
        const column = InboxStage.FUNNEL_STAGES.find((stage) =>
          board.arrangement.columns[stage]?.ids.includes(lumen.id),
        );
        ctx.expect(['Contacted', 'Qualified', 'Proposal']).toContain(column);

        ctx.expect(readCount(yield* run(routine))).toBe(0);
        ctx.expect(calls.count).toBe(1);

        yield* appendLater(mailbox);
        ctx.expect(readCount(yield* run(routine))).toBe(1);
        ctx.expect(cards()).toBe(1);
      }),
    );
  });

  test('Inbox assistant: every stage over the same mail, and nothing new on a second run', async (ctx) => {
    await inSpace(ctx, (calls) =>
      Effect.gen(function* () {
        const mailbox = yield* makeMailbox;
        const routine = yield* create(Templates.inboxAssistant, { mailbox: Ref.make(mailbox) });

        ctx.expect(readCount(yield* run(routine))).toBe(3);
        ctx.expect(yield* Database.query(Filter.type(Person.Person)).run).toHaveLength(1);
        ctx.expect(yield* Database.query(Filter.type(Markdown.Document)).run).toHaveLength(1);
        ctx.expect(yield* drafts).toHaveLength(1);
        const [board] = yield* Database.query(Filter.type(Kanban.Kanban)).run;
        ctx.expect(board.spec.kind === 'items' ? board.spec.items : []).toHaveLength(1);
        const [sheet] = yield* Database.query(Filter.type(Sheet.Sheet)).run;
        ctx.expect((yield* sheetCounts(sheet))[ada.email]).toBe(1);
        // Three summaries, one draft, one research note, one funnel placement.
        ctx.expect(calls.count).toBe(6);

        ctx.expect(readCount(yield* run(routine))).toBe(0);
        ctx.expect(calls.count).toBe(6);

        // Ben's message: its summary and its draft, and Lumen, which Ben joins, researched and placed again.
        yield* appendLater(mailbox);
        ctx.expect(readCount(yield* run(routine))).toBe(1);
        ctx.expect(calls.count).toBe(10);
        ctx.expect(yield* drafts).toHaveLength(2);
        ctx.expect((yield* sheetCounts(sheet))[ben.email]).toBe(1);
      }),
    );
  });
});

/** The routine's position Cursor, which the create flow made. */
const cursorOf = (routine: Routine.Routine) =>
  Effect.gen(function* () {
    if (routine.cursor === undefined) {
      return yield* Effect.die(new Error('The routine has no Cursor.'));
    }
    return yield* Database.load(routine.cursor);
  });

/** The feed positions of the mailbox's messages, in feed order. */
const positions = (mailbox: Mailbox.Mailbox) =>
  Effect.gen(function* () {
    const messages = yield* Feed.query(yield* Database.load(mailbox.feed), Filter.type(Message.Message)).run;
    return messages.map((message) => Feed.getCursor(message));
  });

/**
 * The Contacts script with a page of one message, and a stage that fails on the second message of a read of three:
 * the first run fails on its second page, and the run after it, which reads two, does not.
 */
const FAILS_ON_SECOND_PAGE = INBOX_CONTACTS.replace('const PAGE = 20;', 'const PAGE = 1;')
  .replace(
    "import { Pipeline, Source } from '@dxos/pipeline';",
    "import { Pipeline, Source, Stage } from '@dxos/pipeline';",
  )
  .replace(
    'yield* Stream.fromIterable(messages).pipe(',
    `yield* Stream.fromIterable(messages).pipe(
        Stage.map('fails-on-second', (message: Message.Message) =>
          messages.length === 3 && message === messages[1] ? Effect.die(new Error('second page failed')) : Effect.succeed(message),
        ),`,
  );

describe('mailbox pipeline position', { timeout }, () => {
  test('Sender counts: a reset reads the mail again and leaves the same totals', async (ctx) => {
    await inSpace(ctx, () =>
      Effect.gen(function* () {
        const mailbox = yield* makeMailbox;
        const routine = yield* create(Templates.senderCounts, { mailbox: Ref.make(mailbox) });
        const [sheet] = yield* Database.query(Filter.type(Sheet.Sheet)).run;
        const cursor = yield* cursorOf(routine);

        ctx.expect(readCount(yield* run(routine))).toBe(3);
        const totals = yield* sheetCounts(sheet);
        ctx.expect(cursor.max).toBe((yield* positions(mailbox)).at(-1));
        ctx.expect(cursor.lastTick).toBeDefined();
        ctx.expect(cursor.lastError).toBeUndefined();

        yield* Source.reset(cursor);
        ctx.expect(cursor.max).toBe(Feed.START);
        ctx.expect(readCount(yield* run(routine))).toBe(3);
        ctx.expect(yield* sheetCounts(sheet)).toEqual(totals);
        ctx.expect(cursor.max).toBe((yield* positions(mailbox)).at(-1));
      }),
    );
  });

  test('a run with no Cursor reads the whole feed every time and advances nothing', async (ctx) => {
    await inSpace(ctx, () =>
      Effect.gen(function* () {
        const mailbox = yield* makeMailbox;
        // Scaffolded but not given a Cursor: the script's `cursor` input is unbound, as in a run by hand.
        const routine = yield* Database.add(
          yield* Templates.senderCounts.scaffold({ input: { mailbox: Ref.make(mailbox) } }),
        );
        const [sheet] = yield* Database.query(Filter.type(Sheet.Sheet)).run;

        ctx.expect(readCount(yield* run(routine))).toBe(3);
        ctx.expect(readCount(yield* run(routine))).toBe(3);
        ctx.expect(yield* sheetCounts(sheet)).toEqual({ [OWNER]: 1, [ada.email]: 1, 'noreply@news.example': 1 });
        ctx.expect(routine.cursor).toBeUndefined();
        ctx.expect(yield* Database.query(Filter.type(Cursor.Cursor)).run).toHaveLength(0);
      }),
    );
  });

  test('a run that fails on its second page keeps the first, records the error, and the next run resumes', async (ctx) => {
    await inSpace(ctx, () =>
      Effect.gen(function* () {
        const mailbox = yield* makeMailbox;
        const template = makeMailboxPipeline({
          id: 'org.dxos.routine.test.failsOnSecondPage',
          label: 'Fails on its second page',
          icon: 'ph--warning--regular',
          description: 'Fails on the second message of a read of three.',
          source: FAILS_ON_SECOND_PAGE,
        });
        const routine = yield* create(template, { mailbox: Ref.make(mailbox) });
        const cursor = yield* cursorOf(routine);
        const [first, , last] = yield* positions(mailbox);

        const failed: RunResult = yield* runPipeline(routine);
        ctx.expect(failed.error).toContain('second page failed');
        ctx.expect(cursor.max).toBe(first);
        ctx.expect(cursor.lastError).toContain('second page failed');

        // The next run starts at the second page, and clears the error once it finishes.
        yield* Database.flush({ indexes: true });
        ctx.expect(readCount(yield* run(routine))).toBe(2);
        ctx.expect(cursor.max).toBe(last);
        ctx.expect(cursor.lastError).toBeUndefined();
      }),
    );
  });
});
