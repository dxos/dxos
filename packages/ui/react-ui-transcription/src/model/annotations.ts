//
// Copyright 2026 DXOS.org
//

import { Obj } from '@dxos/echo';
import { type ContentBlock, Message } from '@dxos/types';

/**
 * Marks up `text` with its annotations: a resolved span becomes an object link (`[noun](echo:…)`), which the
 * editor's `objectLinks` extension draws as a chip, and an unresolved one is emphasized. A span whose offsets no
 * longer match its quote, or that overlaps one already marked, is left as plain text.
 */
export const markupAnnotations = (text: string, annotations: readonly ContentBlock.Annotation[]): string => {
  const spans = [...annotations]
    .filter((annotation) => text.slice(annotation.start, annotation.end) === annotation.quote)
    .sort((left, right) => left.start - right.start);
  let result = '';
  let position = 0;
  for (const span of spans) {
    if (span.start < position) {
      continue;
    }
    const label = text.slice(span.start, span.end);
    result += text.slice(position, span.start) + (span.reference ? `[${label}](${span.reference.uri})` : `*${label}*`);
    position = span.end;
  }
  return result + text.slice(position);
};

/**
 * Folds the annotation messages of a feed into the messages they annotate: annotation messages are dropped, and each
 * annotated transcript block's text carries its annotations as markup ({@link markupAnnotations}). A message with no
 * annotations is returned as it is; an annotated one is a copy with the same id.
 */
export const foldAnnotations = (messages: readonly Message.Message[]): Message.Message[] => {
  const byMessage = new Map<string, ContentBlock.Annotation[]>();
  for (const message of messages) {
    for (const block of message.blocks) {
      if (block._tag === 'annotation') {
        const list = byMessage.get(block.message) ?? [];
        list.push(block);
        byMessage.set(block.message, list);
      }
    }
  }

  return messages
    .filter((message) => !message.blocks.every((block) => block._tag === 'annotation'))
    .map((message) => {
      const annotations = byMessage.get(message.id);
      if (!annotations) {
        return message;
      }
      return Obj.make(Message.Message, {
        id: message.id,
        sender: message.sender,
        created: message.created,
        properties: message.properties,
        blocks: message.blocks.map((block, index) =>
          block._tag === 'transcript'
            ? {
                ...block,
                text: markupAnnotations(
                  block.text,
                  annotations.filter((annotation) => annotation.block === index),
                ),
              }
            : block,
        ),
      });
    });
};
