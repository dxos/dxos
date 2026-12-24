//
// Copyright 2026 DXOS.org
//

import { EID, Obj, type Ref } from '@dxos/echo';
import { type ContentBlock, Message } from '@dxos/types';

/**
 * Marks up `text` with its annotations: a resolved span becomes an object link (`[noun](echo:…)`), which the
 * editor's `objectLinks` extension draws as a chip, and an unresolved one is emphasized. A span whose offsets no
 * longer match its quote, or that overlaps one already marked, is left as plain text.
 */
export const markupAnnotations = (text: string, annotations: readonly ContentBlock.Annotation[]): string => {
  const spans = [...annotations]
    .filter((annotation) => text.slice(annotation.start, annotation.end) === annotation.quote)
    // Two annotators may mark the same place; the span that names an object wins, then the longer one.
    .sort(
      (left, right) =>
        left.start - right.start || Number(!!right.reference) - Number(!!left.reference) || right.end - left.end,
    );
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

/** The id of the object a reference points at, whichever space or feed it is in. */
const targetId = (ref: Ref.Ref<Obj.Unknown>): string | undefined => {
  const eid = EID.tryParse(ref.uri);
  return eid && EID.getEntityId(eid);
};

/**
 * Folds the annotation messages of a feed into the messages they annotate: annotation messages are dropped, as are the
 * outline snapshots a live summary keeps beside the lines, and each annotated transcript block's text carries its
 * annotations as markup ({@link markupAnnotations}). A message with no annotations is returned as it is; an annotated
 * one is a copy with the same id.
 */
export const foldAnnotations = (messages: readonly Message.Message[]): Message.Message[] => {
  const byMessage = new Map<string, ContentBlock.Annotation[]>();
  for (const message of messages) {
    for (const block of message.blocks) {
      const id = block._tag === 'annotation' ? targetId(block.message) : undefined;
      if (block._tag === 'annotation' && id) {
        const list = byMessage.get(id) ?? [];
        list.push(block);
        byMessage.set(id, list);
      }
    }
  }

  return messages
    .filter((message) => !message.blocks.every((block) => block._tag === 'annotation' || block._tag === 'summary'))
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
