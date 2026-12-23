//
// Copyright 2026 DXOS.org
//

import { type Message } from '@dxos/types';

/** The text of a message, which is what the composer edits. */
export const getMessageText = (message: Message.Message): string =>
  message.blocks.flatMap((block) => (block._tag === 'text' ? [block.text] : [])).at(0) ?? '';

/** A message's text on one line, without its markdown marks: a link or an image leaves its label. */
export const getMessageSummary = (message: Message.Message): string =>
  getMessageText(message)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/\*\*|~~|`+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
