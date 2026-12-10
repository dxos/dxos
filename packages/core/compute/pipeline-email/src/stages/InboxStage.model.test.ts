//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import { type TestContext, afterEach, beforeEach, describe, test } from 'vitest';

import { AiService } from '@dxos/ai';
import { LanguageModelFixture, TestAiService } from '@dxos/ai/testing';
import { Database, DXN, Feed, Filter, Obj, Ref, Type } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { TestContextService, TestHelpers } from '@dxos/effect/testing';
import { type Stage } from '@dxos/pipeline';
import { DraftMessage, Message, Organization, Person } from '@dxos/types';

import * as InboxStage from './InboxStage.ts';

//
// The stages that call the model, over a small mailbox, against recorded model turns. Regenerate the recordings with
// `DX_UPDATE_MODEL_FIXTURES=1` (and `DX_EDGE_AI_URL=http://localhost:8787/ai` for a local EDGE), running the whole file.
//

const OWNER = 'me@acme.example';

/** A sales-funnel board with the fields of a Kanban the funnel stage reads and writes. */
const Board = Type.makeObject(DXN.make('com.example.type.funnelBoard', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    arrangement: Schema.Struct({
      order: Schema.Array(Schema.String),
      columns: Schema.Record(Schema.String, Schema.Struct({ ids: Schema.Array(Schema.String) })),
    }),
    spec: Schema.Struct({ kind: Schema.Literal('items'), items: Schema.Array(Ref.Ref(Obj.Unknown)) }),
  }),
);

const mail = (
  from: { name: string; email: string },
  to: string,
  created: string,
  threadId: string,
  subject: string,
  text: string,
) => Message.make({ created, threadId, sender: from, properties: { subject, to }, blocks: [{ _tag: 'text', text }] });

const ada = { name: 'Ada Lovelace', email: 'ada@lumen.example' };
const ben = { name: 'Ben Hart', email: 'ben@lumen.example' };
const me = { name: 'Me', email: OWNER };

/** The owner offers Lumen a pilot and Ada asks for pricing; Ben settles a kickoff; a newsletter and a stranger write. */
const mailbox = () => [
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
  mail(me, ben.email, '2026-11-04T09:00:00Z', 'kickoff', 'Kickoff', 'Ben, can we set the kickoff for Monday?'),
  mail(ben, OWNER, '2026-11-04T12:00:00Z', 'kickoff', 'Re: Kickoff', 'Monday works for me. See you then.'),
  mail(
    { name: 'Weekly Digest', email: 'noreply@news.example' },
    OWNER,
    '2026-11-05T08:00:00Z',
    'digest',
    'Your weekly digest',
    'Top stories this week. Unsubscribe at any time.',
  ),
  mail(
    { name: 'Sam', email: 'sam@seo-vendor.example' },
    OWNER,
    '2026-11-05T09:00:00Z',
    'pitch',
    'Grow your traffic',
    'Can we get 15 minutes to show you our SEO package?',
  ),
];

/** The recorded model, counting how many calls the stages make of it. */
const countedModel = () => {
  const calls = { count: 0 };
  const layer = Layer.effect(
    AiService.AiService,
    Effect.map(AiService.tag, (service) => ({
      ...service,
      languageModel: (...args: Parameters<AiService.Service['languageModel']>) => {
        calls.count++;
        return service.languageModel(...args);
      },
    })),
  ).pipe(Layer.provide(TestAiService({ preset: 'edge-local' })));
  return { calls, layer };
};

const timeout = LanguageModelFixture.isUpdateEnabled() ? 240_000 : 30_000;

describe('InboxStage (model)', { tags: ['model-fixture'], timeout }, () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;
  let feed: Feed.Feed;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    ({ db } = await builder.createDatabase({
      types: [Feed.Feed, Message.Message, Organization.Organization, Person.Person, Board],
    }));
    feed = db.add(Feed.make());
    await EffectEx.runPromise(Feed.append(feed, mailbox()).pipe(Effect.provide(Database.layer(db))));
    await db.flush({ indexes: true });
  });

  afterEach(async () => {
    await builder.close();
  });

  /** Runs a test's effect over the database, against the recordings of this file. */
  const run = (ctx: TestContext, effect: Effect.Effect<void, unknown, Database.Service | TestContextService>) =>
    EffectEx.runPromise(TestHelpers.provideTestContext(effect.pipe(Effect.provide(Database.layer(db))), ctx));

  /** Runs `stage` over the feed's messages, oldest first, as `Source.feed` hands them over. */
  const drain = <E, R>(
    stage: Stage.Stage<Message.Message, Message.Message, E, Database.Service | AiService.AiService>,
    ai: Layer.Layer<AiService.AiService, unknown, R>,
  ) =>
    Effect.gen(function* () {
      const messages = (yield* Feed.query(feed, Filter.type(Message.Message)).run).toSorted(
        (left, right) => Date.parse(left.created) - Date.parse(right.created),
      );
      yield* Stream.runDrain(stage(Stream.fromIterable(messages)));
    }).pipe(Effect.provide(ai));

  /** Saves the senders the owner corresponds with as contacts: Ada and Ben, both at Lumen. */
  const saveContacts = Effect.gen(function* () {
    const correspondents = yield* InboxStage.correspondents(feed, [OWNER]);
    const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;
    yield* Stream.runDrain(InboxStage.contacts({ correspondents })(Stream.fromIterable(messages)));
  });

  test('drafts: a draft for each message a person would reply to, and no call for a message already drafted', async (ctx) => {
    await run(
      ctx,
      Effect.gen(function* () {
        const owner = yield* InboxStage.ownerAddresses(feed, [OWNER]);
        const threadOf = yield* InboxStage.threads(feed);
        const save = (message: Message.Message, reply: string) =>
          Effect.sync(() => {
            db.add(
              DraftMessage.make({
                created: message.created,
                sender: { name: 'Me' },
                parentMessage: message.id,
                threadId: message.threadId,
                properties: { mailbox: 'echo:///mailbox', subject: 'Re: reply', to: message.sender.email },
                blocks: [{ _tag: 'text', text: reply }],
              }),
            );
            return true;
          });
        const draftsInSpace = Effect.map(Database.query(Filter.type(Message.Message)).run, (messages) =>
          messages.filter(DraftMessage.instanceOf),
        );

        // Every message a person sent reaches the model: Ada's question, Ben's confirmation and Sam's pitch. The
        // newsletter and the owner's own mail do not.
        const first = countedModel();
        yield* drain(
          InboxStage.drafts({ threadOf, owner, drafted: yield* InboxStage.draftedMessages(), save }),
          first.layer,
        );
        ctx.expect(first.calls.count).toBe(3);
        yield* Effect.promise(() => db.flush({ indexes: true }));
        const drafts = yield* draftsInSpace;
        const to = drafts.map((draft) => draft.properties?.to);
        ctx.expect(to).toContain(ada.email);
        ctx.expect(to).not.toContain('noreply@news.example');
        ctx.expect(to).not.toContain(ben.email);
        ctx.expect(drafts.every((draft) => Message.extractText(draft).length > 0)).toBe(true);

        // Read again, a message that has its draft is skipped before the model: one draft per message. A message
        // the model said needs no reply is asked about again.
        const second = countedModel();
        yield* drain(
          InboxStage.drafts({ threadOf, owner, drafted: yield* InboxStage.draftedMessages(), save }),
          second.layer,
        );
        ctx.expect(second.calls.count).toBe(3 - drafts.length);
        ctx.expect(yield* draftsInSpace).toHaveLength(drafts.length);
      }),
    );
  });

  test('messageSummaries: every message summarized once, newsletter and pitch included', async (ctx) => {
    await run(
      ctx,
      Effect.gen(function* () {
        const saved = new Map<string, string>();
        const save = (message: Message.Message, text: string) =>
          Effect.sync(() => {
            const added = !saved.has(message.id);
            saved.set(message.id, text);
            return added;
          });

        const first = countedModel();
        const summarized = new Set<string>();
        yield* drain(InboxStage.messageSummaries({ summarized, save }), first.layer);
        ctx.expect(first.calls.count).toBe(mailbox().length);
        ctx.expect(saved.size).toBe(mailbox().length);
        ctx.expect([...saved.values()].every((text) => text.length > 0)).toBe(true);

        // A second run over the same mail finds every message summarized and calls nothing.
        const second = countedModel();
        yield* drain(InboxStage.messageSummaries({ summarized: new Set(saved.keys()), save }), second.layer);
        ctx.expect(second.calls.count).toBe(0);
      }),
    );
  });

  test('research: one call and one document per organization, with the sections the prompt asks for', async (ctx) => {
    await run(
      ctx,
      Effect.gen(function* () {
        yield* saveContacts;
        const mailOf = yield* InboxStage.correspondence(feed);
        const documents = new Map<string, readonly InboxStage.Section[]>();
        const save = (organization: Organization.Organization, sections: readonly InboxStage.Section[]) =>
          Effect.sync(() => {
            const created = !documents.has(organization.id);
            documents.set(organization.id, sections);
            return created;
          });

        // Ada and Ben both write from Lumen, so Lumen is researched once; the strangers have no organization.
        const model = countedModel();
        yield* drain(InboxStage.research({ mailOf, save }), model.layer);
        ctx.expect(model.calls.count).toBe(1);
        const [sections] = [...documents.values()];
        ctx.expect(sections.map(({ heading }) => heading)).toEqual(['Overview', 'Relationship', 'Open items']);
        ctx.expect(sections.find(({ heading }) => heading === 'Open items')?.body).toMatch(/pric/i);
      }),
    );
  });

  test('funnel: adds the organization in the stage its mail suggests, and never moves a card back', async (ctx) => {
    await run(
      ctx,
      Effect.gen(function* () {
        yield* saveContacts;
        const mailOf = yield* InboxStage.correspondence(feed);
        const board = db.add(
          Obj.make(Board, {
            name: 'Sales funnel',
            arrangement: {
              order: [...InboxStage.FUNNEL_STAGES],
              columns: Object.fromEntries(InboxStage.FUNNEL_STAGES.map((stage) => [stage, { ids: [] }])),
            },
            spec: { kind: 'items', items: [] },
          }),
        );
        const columnOf = (id: string) =>
          InboxStage.FUNNEL_STAGES.find((stage) => board.arrangement.columns[stage]?.ids.includes(id));
        const move = (id: string, stage: string) =>
          Obj.update(board, (board) => {
            for (const column of Object.values(board.arrangement.columns)) {
              column.ids = column.ids.filter((entry) => entry !== id);
            }
            board.arrangement.columns[stage].ids = [id];
          });

        const first = countedModel();
        yield* drain(InboxStage.funnel({ board, mailOf }), first.layer);
        ctx.expect(first.calls.count).toBe(1);
        ctx.expect(board.spec.items).toHaveLength(1);
        const [lumen] = yield* Database.query(Filter.type(Organization.Organization)).run;
        // A pilot agreed and pricing asked for: past Lead, and no deal is won or lost yet.
        ctx.expect(['Contacted', 'Qualified', 'Proposal']).toContain(columnOf(lumen.id));

        // Placed by hand further along, the card stays there whatever the same mail suggests.
        move(lumen.id, 'Proposal');
        yield* drain(InboxStage.funnel({ board, mailOf }), countedModel().layer);
        ctx.expect(['Proposal', 'Won']).toContain(columnOf(lumen.id));

        // A card already Won is not judged again.
        move(lumen.id, 'Won');
        const won = countedModel();
        yield* drain(InboxStage.funnel({ board, mailOf }), won.layer);
        ctx.expect(won.calls.count).toBe(0);
        ctx.expect(columnOf(lumen.id)).toBe('Won');
        ctx.expect(board.spec.items).toHaveLength(1);
      }),
    );
  });
});
