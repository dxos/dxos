//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { BaseError } from '@dxos/errors';
import { invariant } from '@dxos/invariant';
import { Channel, Message, Person } from '@dxos/types';

import { ThreadCapabilities, type ThreadOperation } from '#types';

import { feedChannelBackend } from '../capabilities/channel-backend-feed.ts';
import connectChannel from './connect-channel.ts';
import createChannel from './create-channel.ts';
import deleteMessage from './delete-message.ts';
import deleteThread from './delete-thread.ts';
import disconnectChannel from './disconnect-channel.ts';
import getChannelStatus from './get-channel-status.ts';
import openDirect from './open-direct.ts';
import sendToChannel from './send-to-channel.ts';
import setReaction from './set-reaction.ts';
import updateMessage from './update-message.ts';

const FAKE_KIND = 'org.dxos.channel.backend.fake';

class RefusedError extends BaseError.extend('RefusedError', 'The backend refused the post.') {}

/** A backend with every optional member, recording what it was asked to do. */
const makeFakeBackend = () => {
  const sent: { thread?: string; text: string }[] = [];
  const removed: string[] = [];
  let running = false;
  const status = (): ThreadOperation.ConnectionStatus => ({ running, state: running ? 'ready' : 'idle' });
  const record = (message: Message.Message, thread?: string) =>
    Effect.sync(() => {
      const text = Message.extractText(message);
      if (text === 'refuse') {
        return Effect.fail(new RefusedError());
      }
      sent.push({ thread, text });
      return Effect.succeed({ messageIds: [`m${sent.length}`], properties: { fake: { thread } } });
    }).pipe(Effect.flatten);

  const provider: ThreadCapabilities.ChannelBackendProvider = {
    kind: FAKE_KIND,
    label: 'Fake',
    createFields: Schema.Struct({}),
    makeConfig: () => Feed.make(),
    subscribe: () => () => {},
    send: (_channel, message) => record(message),
    openDirect: (_channel, person) =>
      Effect.succeed(person.identities?.find((identity) => identity.label === 'fake')?.value),
    threads: {
      send: (_channel, thread, message) => record(message, thread),
      remove: (_channel, thread) =>
        thread === 'locked' ? Effect.fail(new RefusedError()) : Effect.sync(() => void removed.push(thread)),
    },
    connection: {
      start: () => Effect.sync(() => ((running = true), status())),
      stop: () => Effect.sync(() => ((running = false), status())),
      status: () => Effect.sync(status),
    },
  };
  return { provider, sent, removed };
};

/** Capability manager holding the given channel backends, as plugin-thread and backend plugins contribute them. */
const capabilities = (...providers: ThreadCapabilities.ChannelBackendProvider[]) => {
  const manager = CapabilityManager.make({ registry: Registry.make() });
  for (const provider of providers) {
    manager.contribute({
      interface: ThreadCapabilities.ChannelBackend,
      implementation: provider,
      module: provider.kind,
    });
  }
  return manager;
};

/** The printed cause of a failed exit, or undefined when it succeeded. */
const failureOf = <A, E>(exit: Exit.Exit<A, E>): string | undefined =>
  Exit.isFailure(exit) ? String(exit.cause) : undefined;

const testLayer = () => TestDatabaseLayer({ types: [Channel.Channel, Feed.Feed, Message.Message, Person.Person] });

describe('channel operations', () => {
  it.effect('createChannel files the channel in the space, so it can be addressed by reference', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const { object } = yield* createChannel
        .handler({ spaceId: db.spaceId, name: 'general' })
        .pipe(Effect.provideService(Capability.Service, capabilities(feedChannelBackend)));
      expect(Obj.getDatabase(object)).toBe(db);

      const result = yield* sendToChannel
        .handler({ channel: Ref.make(object), text: 'hello' })
        .pipe(Effect.provideService(Capability.Service, capabilities(feedChannelBackend)));
      expect(result).toEqual({ delivered: true });
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('sendToChannel appends to a feed-backed channel', () =>
    Effect.gen(function* () {
      const channel = yield* Database.add(Channel.make({ name: 'general' }));
      yield* Database.flush();

      const result = yield* sendToChannel
        .handler({ channel: Ref.make(channel), text: 'hello' })
        .pipe(Effect.provideService(Capability.Service, capabilities(feedChannelBackend)));
      expect(result).toEqual({ delivered: true });

      const feed = Channel.getFeed(channel);
      expect(feed).toBeDefined();
      if (feed) {
        const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;
        expect(messages.map(Message.extractText)).toEqual(['hello']);
      }
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('setReaction appends a reaction that names its message', () =>
    Effect.gen(function* () {
      const channel = yield* Database.add(Channel.make({ name: 'general' }));
      yield* Database.flush();
      const message = Obj.ID.random();
      const sender = { identityDid: 'did:halo:alice' };
      yield* setReaction
        .handler({ channel, sender, message, emoji: '👍' })
        .pipe(Effect.provideService(Capability.Service, capabilities(feedChannelBackend)));

      const feed = Channel.getFeed(channel);
      const messages = feed ? yield* Feed.query(feed, Filter.type(Message.Message)).run : [];
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatchObject({
        parentMessage: message,
        sender,
        blocks: [{ _tag: 'reaction', emoji: '👍' }],
      });
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('setReaction fails on a backend that does not keep reactions', () =>
    Effect.gen(function* () {
      const { provider, sent } = makeFakeBackend();
      const channel = yield* Database.add(Channel.make({ backend: { kind: FAKE_KIND, config: Feed.make() } }));
      const exit = yield* setReaction
        .handler({ channel, sender: { identityDid: 'did:halo:alice' }, message: Obj.ID.random(), emoji: '👍' })
        .pipe(Effect.provideService(Capability.Service, capabilities(provider)), Effect.exit);
      expect(failureOf(exit)).toContain('ChannelBackendUnsupportedError');
      expect(sent).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('the feed backend lists messages in the order they were sent', () =>
    Effect.gen(function* () {
      const channel = yield* Database.add(Channel.make({ name: 'general' }));
      yield* Database.flush();
      const feed = Channel.getFeed(channel);
      invariant(feed);
      const sender = { identityDid: 'did:halo:alice' };
      const at = (second: number) => ({ created: new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString() });
      const first = Message.make({ ...at(1), sender, blocks: [{ _tag: 'text', text: 'one' }] });
      const reaction = { sender, message: first.id, emoji: '👍' };
      // The removal is stored before the reaction it takes off.
      yield* Feed.append(feed, [
        first,
        Message.make({ ...at(2), sender, blocks: [{ _tag: 'text', text: 'two' }] }),
        Obj.make(Message.Message, { ...Message.makeReaction({ ...reaction, removed: true }), ...at(4) }),
        Obj.make(Message.Message, { ...Message.makeReaction(reaction), ...at(3) }),
      ]);

      let listed: readonly Message.Message[] = [];
      const unsubscribe = feedChannelBackend.subscribe(channel, (messages) => (listed = messages));
      yield* Effect.addFinalizer(() => Effect.sync(unsubscribe));
      const created = () => listed.map((message) => message.created);
      const sent = [1, 2, 3, 4].map((second) => at(second).created);
      yield* Effect.promise(() => expect.poll(created).toEqual(sent));

      const stored = listed[0];
      yield* updateMessage
        .handler({ channel, message: stored, text: 'edited' })
        .pipe(Effect.provideService(Capability.Service, capabilities(feedChannelBackend)));
      yield* Database.flush();
      yield* Effect.promise(() => expect.poll(() => listed.map(Message.extractText)[0]).toBe('edited'));
      expect(created()).toEqual(sent);
    }).pipe(Effect.scoped, Effect.provide(testLayer())),
  );

  it.effect('updateMessage replaces the text of a stored message, and deleteMessage removes it', () =>
    Effect.gen(function* () {
      const channel = yield* Database.add(Channel.make({ name: 'general' }));
      yield* Database.flush();
      const feed = Channel.getFeed(channel);
      invariant(feed);
      const text = (message: Message.Message) => Message.extractText(message);
      const sender = { identityDid: 'did:halo:alice' };
      yield* Feed.append(
        feed,
        ['one', 'two'].map((text) => Message.make({ sender, blocks: [{ _tag: 'text', text }] })),
      );
      const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;
      const first = messages.find((message) => text(message) === 'one');
      invariant(first);

      const provide = Effect.provideService(Capability.Service, capabilities(feedChannelBackend));
      yield* updateMessage.handler({ channel, message: first, text: 'edited' }).pipe(provide);
      const edited = yield* Feed.query(feed, Filter.type(Message.Message)).run;
      expect(edited.map(text).sort()).toEqual(['edited', 'two']);

      yield* deleteMessage.handler({ channel, message: first }).pipe(provide);
      const left = yield* Feed.query(feed, Filter.type(Message.Message)).run;
      expect(left.map(text)).toEqual(['two']);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('sendToChannel with a thread fails on a backend without threads', () =>
    Effect.gen(function* () {
      const channel = yield* Database.add(Channel.make({ name: 'general' }));
      const exit = yield* sendToChannel
        .handler({ channel: Ref.make(channel), thread: 't1', text: 'hello' })
        .pipe(Effect.provideService(Capability.Service, capabilities(feedChannelBackend)), Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        expect(String(exit.cause)).toContain('does not support threads');
      }
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('fails with a typed error when no backend handles the channel', () =>
    Effect.gen(function* () {
      const channel = yield* Database.add(Channel.make({ backend: { kind: FAKE_KIND, config: Feed.make() } }));
      const exit = yield* getChannelStatus
        .handler({ channel: Ref.make(channel) })
        .pipe(Effect.provideService(Capability.Service, capabilities(feedChannelBackend)), Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        expect(String(exit.cause)).toContain('ChannelBackendNotFoundError');
      }
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('deleteThread removes the thread on the backend and reports a refusal as an outcome', () =>
    Effect.gen(function* () {
      const { provider, removed } = makeFakeBackend();
      const channel = yield* Database.add(Channel.make({ backend: { kind: FAKE_KIND, config: Feed.make() } }));
      const withBackend = Effect.provideService(Capability.Service, capabilities(feedChannelBackend, provider));

      expect(yield* deleteThread.handler({ channel: Ref.make(channel), thread: 't1' }).pipe(withBackend)).toEqual({
        deleted: true,
      });
      expect(removed).toEqual(['t1']);

      const refused = yield* deleteThread.handler({ channel: Ref.make(channel), thread: 'locked' }).pipe(withBackend);
      expect(refused.deleted).toBe(false);
      expect(refused.reason).toContain('refused');
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('deleteThread reports a backend that cannot delete threads', () =>
    Effect.gen(function* () {
      const { provider } = makeFakeBackend();
      const threads: ThreadCapabilities.ChannelThreads = {
        send: (_channel, _thread, message) => provider.send(channel, message),
      };
      const channel = yield* Database.add(Channel.make({ backend: { kind: FAKE_KIND, config: Feed.make() } }));
      const result = yield* deleteThread
        .handler({ channel: Ref.make(channel), thread: 't1' })
        .pipe(Effect.provideService(Capability.Service, capabilities({ ...provider, threads })));
      expect(result).toEqual({ deleted: false, reason: 'The Fake channel backend cannot delete threads.' });
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('dispatches threads, direct conversations and the connection to the backend', () =>
    Effect.gen(function* () {
      const { provider, sent } = makeFakeBackend();
      const channel = yield* Database.add(Channel.make({ backend: { kind: FAKE_KIND, config: Feed.make() } }));
      const dima = yield* Database.add(Person.make({ fullName: 'Dima', identities: [{ label: 'fake', value: 'd1' }] }));
      const nobody = yield* Database.add(Person.make({ fullName: 'Nobody' }));
      const withBackend = Effect.provideService(Capability.Service, capabilities(feedChannelBackend, provider));

      const direct = yield* openDirect
        .handler({ channel: Ref.make(channel), person: Ref.make(dima) })
        .pipe(withBackend);
      expect(direct).toEqual({ thread: 'd1' });
      const unreachable = yield* openDirect
        .handler({ channel: Ref.make(channel), person: Ref.make(nobody) })
        .pipe(withBackend);
      expect(unreachable.thread).toBeUndefined();
      expect(unreachable.reason).toContain('Fake');

      const posted = yield* sendToChannel
        .handler({ channel: Ref.make(channel), thread: 'd1', text: 'hi' })
        .pipe(withBackend);
      expect(posted).toEqual({ delivered: true, messageIds: ['m1'], properties: { fake: { thread: 'd1' } } });
      const refused = yield* sendToChannel.handler({ channel: Ref.make(channel), text: 'refuse' }).pipe(withBackend);
      expect(refused).toEqual({ delivered: false, reason: 'The backend refused the post.' });
      expect(sent).toEqual([{ thread: 'd1', text: 'hi' }]);

      expect((yield* getChannelStatus.handler({ channel: Ref.make(channel) }).pipe(withBackend)).status.running).toBe(
        false,
      );
      expect((yield* connectChannel.handler({ channel: Ref.make(channel) }).pipe(withBackend)).status).toEqual({
        running: true,
        state: 'ready',
      });
      expect((yield* disconnectChannel.handler({ channel: Ref.make(channel) }).pipe(withBackend)).status.running).toBe(
        false,
      );
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('openDirect and the connection fail with a typed error on a backend without them', () =>
    Effect.gen(function* () {
      const channel = yield* Database.add(Channel.make({ name: 'general' }));
      const person = yield* Database.add(Person.make({ fullName: 'Dima' }));
      const withFeed = Effect.provideService(Capability.Service, capabilities(feedChannelBackend));

      const direct = yield* openDirect
        .handler({ channel: Ref.make(channel), person: Ref.make(person) })
        .pipe(withFeed, Effect.exit);
      const connect = yield* connectChannel.handler({ channel: Ref.make(channel) }).pipe(withFeed, Effect.exit);
      expect([failureOf(direct), failureOf(connect)]).toEqual([
        expect.stringContaining('ChannelBackendUnsupportedError'),
        expect.stringContaining('ChannelBackendUnsupportedError'),
      ]);
    }).pipe(Effect.provide(testLayer())),
  );
});
