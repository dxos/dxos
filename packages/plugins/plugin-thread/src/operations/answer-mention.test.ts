//
// Copyright 2026 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import * as Effect from 'effect/Effect';
import { describe, onTestFinished, test } from 'vitest';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as PendingReply from '@dxos/app-toolkit/PendingReply';
import { Client } from '@dxos/client';
import { TestBuilder } from '@dxos/client/testing';
import { DXN, Feed, Obj, Ref } from '@dxos/echo';
import { BaseError } from '@dxos/errors';
import { invariant } from '@dxos/invariant';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as Harness from '@dxos/plugin-testing/Harness';
import { ProfileDocumentSchema } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { Channel, Message, Thread } from '@dxos/types';

import * as ThreadPlugin from '#meta';
import { ThreadOperation } from '#types';

const TYPES = [Channel.Channel, Feed.Feed, Message.Message, Thread.Thread];

class OfflineError extends BaseError.extend('OfflineError', 'Offline.') {}

type Input = Parameters<AppCapabilities.ChatAgentRunner['run']>[0];

describe('ThreadOperation.AnswerMention', () => {
  test('shows that it works, then its reply in the same message', async ({ expect }) => {
    const seen: string[][] = [];
    const chat = await setup(() => Effect.promise(async () => (seen.push(await chat.texts()), 'Due Friday.')));
    const earlier = await chat.post('Shipping soon');
    const message = await chat.post('@kai when is it due?', { parentMessage: earlier.id });
    await chat.answer(message);

    expect(seen).toEqual([['Shipping soon', '@kai when is it due?', PendingReply.PENDING_TEXT]]);
    const messages = await chat.read();
    expect(messages.map(Message.extractText)).toEqual(['Shipping soon', '@kai when is it due?', 'Due Friday.']);
    expect(messages.at(-1)?.sender).toMatchObject({ role: 'assistant', name: 'Kai' });

    const [input] = chat.asked;
    expect(input.message.id).toBe(message.id);
    expect(input.feed.id).toBe(chat.feed.id);
    expect(input.messages).toEqual([
      { author: 'Alice', text: 'Shipping soon' },
      { author: 'Alice', text: '@kai when is it due?' },
    ]);
    expect(input.repliedTo).toEqual({ author: 'Alice', text: 'Shipping soon' });
  });

  test('answers only a person who mentions it', async ({ expect }) => {
    const { post, answer, asked, texts } = await setup();
    await answer(await post('When is it due?'));
    await answer(await post('See [Call with @Kai](echo:///01J00000000000000000000000)'));
    await answer(await post('@Kai hello', { sender: { role: 'assistant', name: 'Kai' } }));
    expect(asked).toEqual([]);
    expect(await texts()).not.toContain(PendingReply.PENDING_TEXT);
  });

  test('reads what the message links to, and at most the last twenty messages', async ({ expect }) => {
    const { db, post, answer, asked } = await setup();
    const linked = db.add(Channel.make({ name: 'Uploads' }));
    for (let index = 0; index < 25; index++) {
      await post(`Message ${index}`, { created: new Date(Date.now() - (30 - index) * 60_000).toISOString() });
    }
    await answer(await post(`@Kai see [Uploads](${Obj.getURI(linked)})`));
    expect(asked[0].messages).toHaveLength(20);
    expect(asked[0].messages[0].text).toBe('Message 6');
    expect(asked[0].objects.map(({ id }) => id)).toEqual([linked.id]);
  });

  test('says so when the turn fails or has nothing to say', async ({ expect }) => {
    const replies = [Effect.fail(new OfflineError()), Effect.succeed(undefined)];
    const { post, answer, texts } = await setup(() => replies.shift() ?? Effect.succeed('ok'));
    await answer(await post('@Kai one'));
    await answer(await post('@Kai two'));
    expect(await texts()).toEqual(['@Kai one', PendingReply.FAILED_TEXT, '@Kai two', PendingReply.FAILED_TEXT]);
  });

  test('answers one message at a time, but does not wait for a turn that never ended', async ({ expect }) => {
    let running = 0;
    let most = 0;
    const { post, answer, texts } = await setup(() =>
      Effect.gen(function* () {
        most = Math.max(most, ++running);
        yield* Effect.sleep(300);
        running--;
        return 'ok';
      }),
    );
    await post(PendingReply.PENDING_TEXT, {
      sender: { role: 'assistant', name: 'Kai' },
      blocks: [{ _tag: 'text', text: PendingReply.PENDING_TEXT, pending: true }],
      created: new Date(Date.now() - 10 * 60_000).toISOString(),
    });
    const first = await post('@Kai one');
    const second = await post('@Kai two');
    await Promise.all([answer(first), answer(second)]);
    expect(most).toBe(1);
    expect((await texts()).filter((text) => text === 'ok')).toHaveLength(2);
  });

  test('shows the step the agent is at', async ({ expect }) => {
    const seen: string[] = [];
    const { post, answer, texts } = await setup(({ onStatus }) =>
      Effect.gen(function* () {
        onStatus?.('Query…');
        yield* Effect.sleep(1_500);
        seen.push((yield* Effect.promise(texts)).at(-1) ?? '');
        return 'Due Friday.';
      }),
    );
    await answer(await post('@Kai when is it due?'));
    expect(seen).toEqual(['Query…']);
    expect((await texts()).at(-1)).toBe('Due Friday.');
  });

  test('ends the turn when its message is stopped, and answers the next one', async ({ expect }) => {
    let ended = 0;
    const { post, answer, read, texts, asked } = await setup(({ messages }) =>
      messages.at(-1)?.text === '@Kai one'
        ? Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(() => void ended++)))
        : Effect.succeed('ok'),
    );
    const first = answer(await post('@Kai one'));
    await expect.poll(() => asked.length).toBe(1);
    const pending = (await read()).find(PendingReply.isPending);
    invariant(pending);
    PendingReply.stop(pending);
    await first;
    expect(ended).toBe(1);
    await answer(await post('@Kai two'));
    expect(await texts()).toEqual(['@Kai one', PendingReply.STOPPED_TEXT, '@Kai two', 'ok']);
    expect(asked[1].messages.map(({ text }) => text)).toEqual(['@Kai one', '@Kai two']);
  });

  test('takes a reply that repeats the pending text for a reply', async ({ expect }) => {
    const { post, answer, read } = await setup(() => Effect.succeed(PendingReply.PENDING_TEXT));
    await answer(await post('@Kai say that you are working on it'));
    const reply = (await read()).at(-1);
    expect(reply?.blocks).toEqual([{ _tag: 'text', text: PendingReply.PENDING_TEXT }]);
    // It would wait for the first otherwise.
    await answer(await post('@Kai again'));
    expect((await read()).filter((message) => Message.extractText(message) === PendingReply.PENDING_TEXT)).toHaveLength(
      2,
    );
  });

  test('answers in a thread, and not in a channel kept elsewhere', async ({ expect }) => {
    const { db, post, answer, asked } = await setup();
    const thread = db.add(Thread.make({ status: 'active' }));
    const message = Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: '@Kai hi' }] });
    await db.appendToFeed(await thread.feed.load(), [message]);
    await answer(message, thread);
    expect(asked.map(({ chat }) => chat.id)).toEqual([thread.id]);

    const mirrored = db.add(Channel.make({ name: 'general' }));
    Obj.update(mirrored, (mirrored) => {
      Obj.getMeta(mirrored).keys.push({ source: 'discord.com', id: '1' });
    });
    await answer(await post('@Kai hi'), mirrored);
    expect(asked).toHaveLength(1);
  });
});

/** Alice's app with an agent that answers as `run` does, and what it was asked. */
const setup = async (run: (input: Input) => Effect.Effect<string | undefined, Error> = () => Effect.succeed('ok')) => {
  const testBuilder = new TestBuilder();
  onTestFinished(() => testBuilder.destroy());
  const client = new Client({ services: testBuilder.createLocalClientServices(), types: TYPES });
  await client.initialize();
  onTestFinished(() => client.destroy());
  await client.halo.createIdentity(create(ProfileDocumentSchema, { displayName: 'Alice' }));
  const space = await client.spaces.create();
  await space.waitUntilReady();
  const identityDid = client.halo.identity.get()?.did;

  const asked: Input[] = [];
  const host = Plugin.define(Plugin.makeMeta({ key: DXN.make('com.example.plugin.host'), name: 'Host' })).pipe(
    Plugin.addModule({
      id: 'host',
      provides: [AppCapabilities.ChatAgentRunner, ClientCapabilities.Client],
      activatesOn: ActivationEvents.Startup,
      activate: () =>
        Effect.succeed([
          Capability.contribute(AppCapabilities.ChatAgentRunner, {
            run: (input) => Effect.suspend(() => (asked.push(input), run(input))),
          }),
          Capability.contribute(ClientCapabilities.Client, client),
        ]),
    }),
    Plugin.make,
  );
  const harness = await Harness.createComposerTestApp({ plugins: [host(), ThreadPlugin.make()] });
  onTestFinished(() => harness[Symbol.asyncDispose]());

  const channel = space.db.add(Channel.make({ name: 'engineering' }));
  await channel.backend.config.load();
  const feed = Channel.getFeed(channel);
  invariant(feed);
  const read = async () => Thread.sortMessages(await space.db.query(Thread.messagesQuery(feed)).run());
  const texts = async () => (await read()).map(Message.extractText);
  const post = async (text: string, props: Partial<Parameters<typeof Message.make>[0]> = {}) => {
    const message = Message.make({ sender: { identityDid }, blocks: [{ _tag: 'text', text }], ...props });
    await space.db.appendToFeed(feed, [message]);
    return message;
  };
  const answer = (message: Message.Message, chat: Obj.Unknown = channel) =>
    harness.invoke(ThreadOperation.AnswerMention, { chat: Ref.make(chat), message: message.id });
  return { db: space.db, channel, feed, asked, read, texts, post, answer };
};
