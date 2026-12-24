//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Message } from '@dxos/types';

import { type Reaction, reduceReactions } from './reactions.ts';

const say = (name: string, text: string) =>
  Message.make({ sender: { identityDid: name, name }, blocks: [{ _tag: 'text', text }] });

const react = (name: string, message: Message.Message, emoji: string, removed?: boolean) =>
  Message.makeReaction({ sender: { identityDid: name, name }, message: message.id, emoji, removed });

const summarize = (reactions: readonly Reaction[] | undefined) =>
  reactions?.map(({ emoji, reactions }) => [emoji, ...reactions.map(({ sender }) => sender.name)]);

describe('reduceReactions', () => {
  test('folds reactions into the message they are on', ({ expect }) => {
    const first = say('alice', 'one');
    const second = say('bob', 'two');
    const result = reduceReactions([
      first,
      react('bob', first, '👍'),
      second,
      react('carol', first, '🎉'),
      react('carol', first, '👍'),
    ]);
    expect(result.messages).toEqual([first, second]);
    expect(summarize(result.reactions.get(first.id))).toEqual([
      ['👍', 'bob', 'carol'],
      ['🎉', 'carol'],
    ]);
    expect(result.reactions.get(second.id)).toBeUndefined();
  });

  test('counts a person once for each emoji, by their last word on it', ({ expect }) => {
    const message = say('alice', 'one');
    const reduce = (...reactions: Message.Message[]) =>
      summarize(reduceReactions([message, ...reactions]).reactions.get(message.id));
    expect(reduce(react('bob', message, '👍'), react('bob', message, '👍'))).toEqual([['👍', 'bob']]);
    expect(reduce(react('bob', message, '👍'), react('bob', message, '👍', true))).toBeUndefined();
    expect(
      reduce(react('bob', message, '👍'), react('carol', message, '👍'), react('bob', message, '👍', true)),
    ).toEqual([['👍', 'carol']]);
    expect(reduce(react('bob', message, '👍'), react('bob', message, '👍', true), react('bob', message, '👍'))).toEqual(
      [['👍', 'bob']],
    );
  });

  test('a reaction to a message that is gone has no row', ({ expect }) => {
    const gone = say('alice', 'gone');
    const kept = say('alice', 'kept');
    expect(reduceReactions([kept, react('bob', gone, '👍')]).messages).toEqual([kept]);
  });
});
