//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Agent from '@dxos/compute/Agent';
import * as Routine from '@dxos/compute/Routine';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trigger from '@dxos/compute/Trigger';
import { Annotation, Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { Pipeline } from '@dxos/echo-memory';
import { MemorySqlite } from '@dxos/echo-memory-sqlite';
import * as RdfStore from '@dxos/echo-memory/RdfStore';
import { invariant } from '@dxos/invariant';
import { Profile } from '@dxos/pipeline-conversation';
import { ScriptedExtractor } from '@dxos/pipeline-conversation/testing';
import { Channel, Message, Person } from '@dxos/types';

import * as ConversationRoutine from './ConversationRoutine.ts';
import { FactLookupOffError } from './errors.ts';
import analyzeConversation from './operations/analyze-conversation.ts';
import { prepareCurrentLookup, prepareLookup } from './operations/lookup.ts';
import { queryCompactFacts } from './operations/query-facts.ts';

const TestLayer = Layer.mergeAll(
  TestDatabaseLayer({
    types: [
      Agent.Session,
      Channel.Channel,
      Feed.Feed,
      Message.Message,
      Person.Person,
      Routine.Routine,
      Trigger.Trigger,
    ],
  }),
  ServiceBroker.layerRequirements(RdfStore.RdfStore).pipe(Layer.provideMerge(MemorySqlite.layerMemory)),
  ScriptedLanguageModel.scriptedAiService(ScriptedExtractor.make()),
);

const setup = Effect.gen(function* () {
  const channel = yield* Database.add(Channel.make({ name: 'general' }));
  const feed = Channel.getFeed(channel);
  invariant(feed);
  return { channel, feed };
});

const triggerOf = (routine: Routine.Routine) => Database.load(routine.triggers[0]);

const say = (created: Date, text: string) =>
  Message.make({ created: created.toISOString(), sender: { name: 'Alice' }, blocks: [{ _tag: 'text', text }] });

describe('ConversationRoutine', () => {
  it.live('makes one routine per conversation, which reads messages sent after it was turned on', () =>
    Effect.gen(function* () {
      const { channel, feed } = yield* setup;
      yield* Feed.append(feed, [say(new Date(Date.now() - 60_000), 'I own the past.')]);
      const routine = yield* ConversationRoutine.enable(channel, { remote: true });
      invariant(routine);
      expect((yield* ConversationRoutine.enable(channel, { remote: true }))?.id).toBe(routine.id);
      expect(yield* Database.query(Filter.type(Routine.Routine)).run).toHaveLength(1);

      const trigger = yield* triggerOf(routine);
      expect(trigger).toMatchObject({ enabled: true, remote: true, concurrency: 1 });
      expect(trigger.spec?.kind === 'feed' && trigger.spec.feed?.uri).toBe(Ref.make(feed).uri);

      yield* Feed.append(feed, [say(new Date(Date.now() + 1_000), 'I own the future.')]);
      const since = trigger.input?.since;
      invariant(typeof since === 'string');
      const input = { subject: Ref.make(channel), since, routine: Ref.make(routine) };
      expect(yield* analyzeConversation.handler(input)).toEqual({ read: 1, facts: 1, forgotten: 0 });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('records what its runs did beside the facts, in one state per conversation', () =>
    Effect.gen(function* () {
      const { channel, feed } = yield* setup;
      const store = yield* RdfStore.RdfStore;
      const states = store
        .query(Pipeline.SPARQL)
        .pipe(Effect.map((rows) => Pipeline.fromValues(rows.map(({ state }) => state.value))));
      const run = analyzeConversation.handler({ subject: Ref.make(channel) });

      yield* run;
      expect(yield* states).toEqual([]);

      const [first, second] = [new Date(1_000), new Date(2_000)];
      yield* Feed.append(feed, [say(first, 'I own the parser.')]);
      yield* run;
      yield* Feed.append(feed, [say(second, 'I own the lexer.')]);
      yield* run;
      yield* run;

      const [state, ...others] = yield* states;
      expect(others).toEqual([]);
      expect(state).toMatchObject({
        id: Profile.uriOf(channel),
        name: 'general',
        status: 'done',
        facts: 2,
        sources: [{ items: 2, firstItemAt: first.toISOString(), lastItemAt: second.toISOString() }],
      });
      expect(state.stages.map(({ id, models }) => [id, models.reduce((sum, { calls }) => sum + calls, 0)])).toEqual([
        ['read', 0],
        ['match-contacts', 0],
        ['extract-facts', 2],
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('keeps a run state that it cannot read, beside the one it writes', () =>
    Effect.gen(function* () {
      const { channel, feed } = yield* setup;
      const store = yield* RdfStore.RdfStore;
      const run = analyzeConversation.handler({ subject: Ref.make(channel) });
      const values = store.query(Pipeline.SPARQL).pipe(Effect.map((rows) => rows.map(({ state }) => state.value)));

      const unreadable = JSON.stringify({ id: Profile.uriOf(channel), name: 'general', version: 'newer' });
      const node = Pipeline.iriOf({ id: Profile.uriOf(channel), name: 'general' });
      yield* store.write([
        {
          _tag: 'insert',
          quads: [
            {
              s: { termType: 'NamedNode', value: node },
              p: { termType: 'NamedNode', value: Pipeline.STATE },
              o: { termType: 'Literal', value: unreadable, datatype: Pipeline.JSON_DATATYPE },
              g: { termType: 'NamedNode', value: Pipeline.GRAPH },
            },
          ],
        },
      ]);

      yield* Feed.append(feed, [say(new Date(1_000), 'I own the parser.')]);
      yield* run;
      yield* Feed.append(feed, [say(new Date(2_000), 'I own the lexer.')]);
      yield* run;

      const stored = yield* values;
      expect(stored).toHaveLength(2);
      expect(stored).toContain(unreadable);
      expect(Pipeline.fromValues(stored)).toMatchObject([{ facts: 2, sources: [{ items: 2 }] }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('says whether it is on', () =>
    Effect.gen(function* () {
      const { channel } = yield* setup;
      expect(yield* ConversationRoutine.isEnabled(channel)).toBe(false);
      yield* ConversationRoutine.enable(channel, { remote: false });
      expect(yield* ConversationRoutine.isEnabled(channel)).toBe(true);
      yield* ConversationRoutine.disable(channel);
      expect(yield* ConversationRoutine.isEnabled(channel)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('counts for a mention in its own chat, not in one that links to it', () =>
    Effect.gen(function* () {
      const { channel, feed } = yield* setup;
      yield* ConversationRoutine.enable(channel, { remote: false });
      const other = yield* Database.add(Channel.make({ name: 'other' }));
      const otherFeed = Channel.getFeed(other);
      invariant(otherFeed);
      const sessionOn = Effect.fnUntraced(function* (subject: Obj.Unknown) {
        const session = yield* Database.add(Agent.makeSession({ feed: Ref.make(yield* Database.add(Feed.make())) }));
        Agent.linkCompanion({ session, subject });
        return session;
      });
      expect(yield* ConversationRoutine.isEnabledFor(channel, yield* sessionOn(feed))).toBe(true);
      expect(yield* ConversationRoutine.isEnabledFor(channel, yield* sessionOn(otherFeed))).toBe(false);
      // An assistant panel beside the chat is the reader's own.
      expect(yield* ConversationRoutine.isEnabledFor(channel, yield* sessionOn(channel))).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('is off when its trigger was deleted', () =>
    Effect.gen(function* () {
      const { channel } = yield* setup;
      const routine = yield* ConversationRoutine.enable(channel, { remote: false });
      invariant(routine);
      yield* Database.remove(yield* triggerOf(routine));
      yield* Database.flush();
      expect(yield* ConversationRoutine.isEnabled(channel)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('turned off and on again, it starts from then', () =>
    Effect.gen(function* () {
      const { channel } = yield* setup;
      const routine = yield* ConversationRoutine.enable(channel, { remote: true });
      invariant(routine);
      const trigger = yield* triggerOf(routine);
      const first = String(trigger.input?.since);
      yield* ConversationRoutine.disable(channel);
      expect(trigger.enabled).toBe(false);
      yield* Effect.sleep('5 millis');
      yield* ConversationRoutine.enable(channel, { remote: true });
      expect(trigger.enabled).toBe(true);
      expect(String(trigger.input?.since) > first).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('EDGE starts at the end of the feed, also when turned on again', () =>
    Effect.gen(function* () {
      const { channel, feed } = yield* setup;
      const newest = Effect.fnUntraced(function* () {
        const items = yield* Feed.query(feed, Filter.type(Message.Message)).run;
        const cursors = items.map((item) => Number(Feed.getCursor(item)));
        return Option.some(Feed.Cursor.make(String(Math.max(...cursors))));
      });
      yield* Feed.append(feed, [say(new Date(), 'I own the first.'), say(new Date(), 'I own the second.')]);
      yield* Database.flush();
      const routine = yield* ConversationRoutine.enable(channel, { remote: true });
      invariant(routine);
      const trigger = yield* triggerOf(routine);
      expect(Annotation.get(trigger, Feed.CursorAnnotation)).toEqual(yield* newest());

      yield* ConversationRoutine.disable(channel);
      yield* Feed.append(feed, [say(new Date(), 'I own the third.')]);
      yield* Database.flush();
      yield* ConversationRoutine.enable(channel, { remote: true });
      expect(Annotation.get(trigger, Feed.CursorAnnotation)).toEqual(yield* newest());
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('turned on again without EDGE, it runs here', () =>
    Effect.gen(function* () {
      const { channel } = yield* setup;
      const routine = yield* ConversationRoutine.enable(channel, { remote: true });
      invariant(routine);
      yield* ConversationRoutine.disable(channel);
      yield* ConversationRoutine.enable(channel, { remote: false });
      expect(yield* triggerOf(routine)).toMatchObject({ enabled: true, remote: false, spec: { kind: 'subscription' } });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('without EDGE it wakes only for messages sent since it was turned on', () =>
    Effect.gen(function* () {
      const { channel, feed } = yield* setup;
      yield* Feed.append(feed, [say(new Date(Date.now() - 60_000), 'I own the past.')]);
      const routine = yield* ConversationRoutine.enable(channel, { remote: false });
      invariant(routine);
      yield* Feed.append(feed, [say(new Date(Date.now() + 1_000), 'I own the future.')]);
      yield* Database.flush();
      const { spec } = yield* triggerOf(routine);
      invariant(spec?.kind === 'subscription');
      const woken = yield* Database.query(Query.fromAst(spec.query.ast)).run;
      expect(woken.filter((item) => Obj.instanceOf(Message.Message, item)).map(Message.extractText)).toEqual([
        'I own the future.',
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('of two that devices made at once, the newer turns itself off when it wakes', () =>
    Effect.gen(function* () {
      const { channel, feed } = yield* setup;
      const since = new Date(0).toISOString();
      const add = Effect.fnUntraced(function* () {
        const routine = yield* Database.add(
          ConversationRoutine.make({ subject: channel, feed }, { since, remote: true }),
        );
        Obj.update(routine, (routine) => {
          Obj.getMeta(routine).keys.push({ ...ConversationRoutine.routineKey(channel) });
        });
        return routine;
      });
      const [older, newer] = [yield* add(), yield* add()].sort((left, right) => left.id.localeCompare(right.id));
      yield* Feed.append(feed, [say(new Date(), 'I own the parser.')]);
      const run = (routine: Routine.Routine) =>
        analyzeConversation.handler({ subject: Ref.make(channel), since, routine: Ref.make(routine) });
      expect(yield* run(newer)).toMatchObject({ read: 0 });
      expect((yield* triggerOf(newer)).enabled).toBe(false);
      expect(yield* run(older)).toMatchObject({ read: 1 });
      expect((yield* triggerOf(older)).enabled).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('a session keeps no lookups in a chat whose reading was turned off, unlike one it was never on for', () =>
    Effect.gen(function* () {
      const { channel, feed } = yield* setup;
      const never = yield* Database.add(Channel.make({ name: 'never' }));
      const neverFeed = Channel.getFeed(never);
      invariant(neverFeed);
      const sessionOf = Effect.fnUntraced(function* (subject: Obj.Unknown) {
        const session = yield* Database.add(Agent.makeSession({ feed: Ref.make(yield* Database.add(Feed.make())) }));
        Agent.linkCompanion({ session, subject });
        return session;
      });
      const inChat = [yield* sessionOf(channel), yield* sessionOf(feed)];
      const elsewhere = [yield* sessionOf(never), yield* sessionOf(neverFeed)];

      yield* ConversationRoutine.enable(channel, { remote: true });
      yield* Effect.forEach([undefined, ...inChat, ...elsewhere], prepareLookup);

      yield* ConversationRoutine.disable(channel);
      for (const session of inChat) {
        expect(yield* Effect.flip(prepareLookup(session))).toBeInstanceOf(FactLookupOffError);
      }
      yield* Effect.forEach([undefined, ...elsewhere], prepareLookup);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live("a lookup leaves out a deleted message's facts before any run has seen the deletion", () =>
    Effect.gen(function* () {
      const { channel, feed } = yield* setup;
      const messages = [say(new Date(), 'I own the parser.'), say(new Date(), 'I own the mailer.')];
      yield* Feed.append(feed, messages);
      yield* analyzeConversation.handler({ subject: Ref.make(channel), since: new Date(0).toISOString() });
      yield* Feed.remove(feed, [messages[0]]);
      // Called by no assistant, where EDGE provides no `Agent.Service`.
      yield* prepareCurrentLookup;
      const { facts } = yield* queryCompactFacts({});
      expect(facts.map(({ object }) => object)).toEqual(['the mailer']);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('a routine that belongs to something else is left on', () =>
    Effect.gen(function* () {
      const { channel, feed } = yield* setup;
      yield* ConversationRoutine.enable(channel, { remote: true });
      const other = yield* Database.add(Channel.make({ name: 'other' }));
      const routine = yield* ConversationRoutine.enable(other, { remote: true });
      invariant(routine);
      yield* Feed.append(feed, [say(new Date(), 'I own the parser.')]);
      const since = new Date(0).toISOString();
      const input = { subject: Ref.make(channel), since, routine: Ref.make(routine) };
      expect(yield* analyzeConversation.handler(input)).toMatchObject({ read: 1 });
      expect((yield* triggerOf(routine)).enabled).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );
});
