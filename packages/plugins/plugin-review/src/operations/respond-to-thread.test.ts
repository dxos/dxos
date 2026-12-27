//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as PendingReply from '@dxos/app-toolkit/PendingReply';
import { Ref } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { Message, Thread } from '@dxos/types';

import { CommentOperation } from '#types';

import { CommentNotPersistedError } from '../errors.ts';
import { createSubscriptionHarness, preloadSubscriptionHarness } from '../testing/subscription-fixtures.ts';

await preloadSubscriptionHarness();

/** A thread whose comments are answered by `run`. */
const setup = async (run: AppCapabilities.CommentsAgentRunner['run']) => {
  const { harness, subject, thread, aliceDid, comment } = await createSubscriptionHarness({
    agentRunner: { run },
    agentIdentity: { name: 'Kai' },
  });
  const ask = async (text: string) => {
    const message = await comment(aliceDid, text);
    await harness.invoke(CommentOperation.RespondToThread, {
      thread: Ref.make(thread),
      subject: Ref.make(subject),
      messageId: message.id,
    });
  };
  const read = () => Thread.loadMessages(thread);
  return { ask, read };
};

/** Answers a comment with a runner that settles as `run` does; returns the thread's [sender, text] pairs. */
const respond = async (run: Effect.Effect<string | undefined, Error>) => {
  const { ask, read } = await setup(() => run);
  await ask('@Kai when is this due?');
  const messages = await read();
  return messages.map(({ sender, blocks }) => [
    `${sender.role}${sender.name ? ` (${sender.name})` : ''}`,
    blocks.map((block) => (block._tag === 'text' ? block.text : block._tag)).join(),
  ]);
};

describe('CommentOperation.RespondToThread', () => {
  test("posts the turn's reply in the agent's name in place of the pending message", async ({ expect }) => {
    expect(await respond(Effect.succeed('Due Friday.'))).toEqual([
      ['user', '@Kai when is this due?'],
      ['assistant (Kai)', 'Due Friday.'],
    ]);
  });

  test('posts nothing for a turn without a reply', async ({ expect }) => {
    expect(await respond(Effect.succeed(undefined))).toEqual([['user', '@Kai when is this due?']]);
  });

  test('says the turn failed when the run fails', async ({ expect }) => {
    expect(await respond(Effect.fail(new CommentNotPersistedError()))).toEqual([
      ['user', '@Kai when is this due?'],
      ['assistant (Kai)', PendingReply.FAILED_TEXT],
    ]);
  });

  test('shows the step the agent is at', async ({ expect }) => {
    const seen: string[] = [];
    const { ask, read } = await setup(({ onStatus }) =>
      Effect.gen(function* () {
        onStatus?.('Update Object…');
        yield* Effect.sleep(1_500);
        seen.push(...(yield* Effect.promise(read)).map(Message.extractText));
        return 'Done.';
      }),
    );
    await ask('@Kai fix it');
    expect(seen).toEqual(['@Kai fix it', 'Update Object…']);
    expect((await read()).map(Message.extractText)).toEqual(['@Kai fix it', 'Done.']);
  });

  test('ends only the turn whose message is stopped', async ({ expect }) => {
    const started: string[] = [];
    let ended = 0;
    const { ask, read } = await setup(({ message }) => {
      const text = Message.extractText(message);
      started.push(text);
      return text === '@Kai one'
        ? Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(() => void ended++)))
        : Effect.succeed('ok');
    });
    const first = ask('@Kai one');
    await expect.poll(() => started).toEqual(['@Kai one']);
    const second = ask('@Kai two');
    await expect.poll(async () => (await read()).filter(PendingReply.isPending).length).toBe(2);
    const pending = (await read()).find(PendingReply.isPending);
    invariant(pending);
    PendingReply.stop(pending);
    await Promise.all([first, second]);
    expect(ended).toBe(1);
    expect(started).toEqual(['@Kai one', '@Kai two']);
    expect((await read()).filter(({ sender }) => sender.role === 'assistant').map(Message.extractText)).toEqual([
      PendingReply.STOPPED_TEXT,
      'ok',
    ]);
  });
});
