//
// Copyright 2026 DXOS.org
//

import { type Message } from '@dxos/types';

export type FormatTranscriptOptions = {
  /** The heading a message's text appears under; called only for messages that have text. */
  getAuthor: (message: Message.Message) => string;
};

/**
 * The thread as markdown: each message's prose under its author's name. Synthetic text (injected
 * context, tool output) and non-text blocks are left out, so a message with neither is skipped.
 */
export const formatTranscript = (
  messages: readonly Message.Message[],
  { getAuthor }: FormatTranscriptOptions,
): string =>
  messages
    .flatMap((message) => {
      const text = message.blocks
        .flatMap((block) => (block._tag === 'text' && block.disposition !== 'synthetic' ? [block.text] : []))
        .join('\n')
        .trim();
      return text ? [`**${getAuthor(message)}**\n\n${text}`] : [];
    })
    .join('\n\n');
