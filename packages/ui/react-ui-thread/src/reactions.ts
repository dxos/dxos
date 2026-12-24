//
// Copyright 2026 DXOS.org
//

import { type Message } from '@dxos/types';

/** An emoji on a message, with the reaction of each person who put it there. */
export type Reaction = {
  emoji: string;
  /** One per person, in the order they reacted. */
  reactions: readonly Message.Message[];
};

/** Stable per-sender key: prefers the DID, then the (deprecated) identity key, then name/email, else 'anon'. */
export const senderKey = ({ sender }: Message.Message): string =>
  sender.identityDid ?? sender.identityKey ?? sender.name ?? sender.email ?? 'anon';

/**
 * Splits ascending `messages` into the ones with a row of their own and the reactions to each, by message id. The last
 * word of a person on an emoji counts, and a reaction whose message is gone counts for nothing.
 */
export const reduceReactions = (
  messages: readonly Message.Message[],
): { messages: readonly Message.Message[]; reactions: ReadonlyMap<string, readonly Reaction[]> } => {
  const rows: Message.Message[] = [];
  const byMessage = new Map<string, Map<string, Map<string, Message.Message>>>();
  for (const message of messages) {
    const block = message.blocks.find((block) => block._tag === 'reaction');
    if (block?._tag !== 'reaction') {
      rows.push(message);
      continue;
    }
    if (!message.parentMessage) {
      continue;
    }

    const byEmoji = byMessage.get(message.parentMessage) ?? new Map<string, Map<string, Message.Message>>();
    byMessage.set(message.parentMessage, byEmoji);
    const bySender = byEmoji.get(block.emoji) ?? new Map<string, Message.Message>();
    const sender = senderKey(message);
    if (block.removed) {
      bySender.delete(sender);
    } else if (!bySender.has(sender)) {
      bySender.set(sender, message);
    }
    if (bySender.size > 0) {
      byEmoji.set(block.emoji, bySender);
    } else {
      // Dropped, so that the emoji comes last when somebody puts it back.
      byEmoji.delete(block.emoji);
    }
  }

  const reactions = new Map<string, readonly Reaction[]>();
  for (const [id, byEmoji] of byMessage) {
    if (byEmoji.size > 0) {
      reactions.set(
        id,
        [...byEmoji].map(([emoji, bySender]) => ({ emoji, reactions: [...bySender.values()] })),
      );
    }
  }
  return { messages: rows, reactions };
};
