//
// Copyright 2026 DXOS.org
//

import { type Message } from '@dxos/types';

/** The text of a message, which is what the composer edits. */
export const getMessageText = (message: Message.Message): string =>
  message.blocks.flatMap((block) => (block._tag === 'text' ? [block.text] : [])).at(0) ?? '';

/**
 * A link or an image, whose address may hold balanced parentheses. Neither part runs past the bracket that would open
 * the next one, so unmatched brackets do not each scan the rest of the text.
 */
const LINK = /!?(?<!\\)\[((?:\\.|[^[\]\\])*)\]\((?:[^()]|\([^()]*\))*\)/g;

/** A message's text on one line, without its markdown marks: a link or an image leaves its label. */
export const getMessageSummary = (message: Message.Message): string =>
  getMessageText(message)
    .replace(LINK, (_match, label: string) => label.replace(/\\([[\]\\])/g, '$1'))
    .replace(/^[ \t]*(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/\*\*|~~|`+/g, '')
    .replace(/(?<![\p{L}\p{N}*])\*(?=\S)([^*\n]+)(?<=\S)\*(?![\p{L}\p{N}*])/gu, '$1')
    .replace(/(?<![\p{L}\p{N}_])(_{1,2})(?=\S)([^_\n]+)(?<=\S)\1(?![\p{L}\p{N}_])/gu, '$2')
    .replace(/\s+/g, ' ')
    .trim();
