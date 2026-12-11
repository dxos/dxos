//
// Copyright 2026 DXOS.org
//

import { isLaneRow } from '@dxos/react-ui-assistant/types';
import { type Message } from '@dxos/types';

export type FormatTranscriptOptions = {
  /** The heading a message's text appears under; called only for messages that have text. */
  getAuthor: (message: Message.Message) => string;
};

/**
 * The thread as markdown: each message's prose under its author's name. Synthetic text (injected
 * context, tool output), non-text blocks and lane cards are left out, so a message with none of its
 * own prose is skipped.
 */
export const formatTranscript = (
  messages: readonly Message.Message[],
  { getAuthor }: FormatTranscriptOptions,
): string =>
  messages
    .flatMap((message) => {
      if (isLaneRow(message)) {
        return [];
      }
      const text = message.blocks
        .flatMap((block) => (block._tag === 'text' && block.disposition !== 'synthetic' ? [block.text] : []))
        .join('\n');
      // Kept as written: trimming would strip the indentation of a code block that opens the message.
      return text.trim() ? [`**${getAuthor(message)}**\n\n${text}`] : [];
    })
    .join('\n\n');
