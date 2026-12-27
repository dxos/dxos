//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { Annotation, DXN, Obj, Ref, Type } from '@dxos/echo';
import { type MakeOptional, deepMapValues } from '@dxos/util';

import * as Actor from './Actor.ts';
import * as ContentBlock from './ContentBlock.ts';

/**
 * A file or object attached to a message, separate from its (textual/streamed) `blocks`. The
 * preferred way to link a message to a stored object (e.g. a `Blob`) — see
 * {@link ContentBlock.Reference} for the deprecated block-based alternative.
 */
export const Attachment = Schema.Struct({
  /** Display name (e.g. the original filename). */
  name: Schema.optional(Schema.String),
  /** Reference to the attached object (e.g. a `Blob` or `File`). */
  ref: Ref.Ref(Obj.Unknown),
  /** The source message's `Content-ID` for this attachment, if any — matches a `cid:` reference in an HTML body. */
  contentId: Schema.optional(Schema.String),
});

export interface Attachment extends Schema.Schema.Type<typeof Attachment> {}

/**
 * Message object.
 */
// TODO(wittjosiah): Add read status:
//  - Read receipts need to be per space member.
//  - Read receipts don't need to be added to schema until they being implemented.
export class Message extends Type.makeObject<Message>(DXN.make('org.dxos.type.message', '0.1.0'))(
  Schema.Struct({
    id: Obj.ID, // TODO(burdon): Remove (from all types in this package).
    parentMessage: Schema.optional(Obj.ID),
    /** Optional grouping identifier for related messages. */
    threadId: Schema.optional(Schema.String),
    /** Message creation timestamp. NOTE: May be different from the object creation timestamp. */
    created: Schema.String.pipe(
      Schema.annotate({ description: 'ISO date string when the message was sent.' }),
      Annotation.GeneratorAnnotation.set('date.iso8601'),
    ),
    sender: Actor.Actor.pipe(Schema.annotate({ description: 'Identity of the message sender.' })),
    blocks: Schema.Array(ContentBlock.Any).annotate({
      description: 'Contents of the message.',
      default: [],
    }),
    attachments: Schema.optional(
      Schema.Array(Attachment).annotate({
        description: 'Files or objects attached to the message (e.g. email attachments).',
      }),
    ),

    /**
     * Custom properties for specific message types (e.g. attention context, email subject, etc.).
     * @deprecated Use annotations.
     **/
    // TODO(dmaretskyi): Add tool call ID here.
    properties: Schema.optional(
      Schema.Record(Schema.String, Schema.Any).annotate({
        description: 'Custom properties for specific message types (e.g. attention context, email subject, etc.).',
      }),
    ),
  }).pipe(
    Annotation.LabelAnnotation.set(['properties.subject']),
    Annotation.IconAnnotation.set({ icon: 'ph--note--regular', hue: 'rose' }),
    Annotation.UserType.set(),
  ),
) {}

export const make = ({
  created,
  sender,
  blocks = [],
  properties,
  ...rest
}: MakeOptional<Omit<Obj.MakeProps<typeof Message>, 'sender'>, 'created' | 'blocks'> & {
  sender: Actor.Actor | Actor.Role;
}) => {
  return Obj.make(Message, {
    created: created ?? new Date().toISOString(),
    sender: typeof sender === 'string' ? { role: sender } : sender,
    blocks,
    properties,
    ...rest,
  });
};

/** Makes the message that puts an emoji on another one, or takes it off again (`removed`). */
export const makeReaction = ({
  sender,
  message,
  emoji,
  removed,
}: {
  sender: Actor.Actor;
  /** Id of the message reacted to. */
  message: Obj.ID;
  emoji: string;
  removed?: boolean;
}): Message =>
  make({ sender, parentMessage: message, blocks: [{ _tag: 'reaction', emoji, ...(removed && { removed }) }] });

/** Replaces the text of a stored message, leaving its other blocks. */
export const setText = (message: Message, text: string): void => {
  Obj.update(message, (message) => {
    const block = message.blocks.find((block) => block._tag === 'text');
    if (block?._tag === 'text') {
      block.text = text;
    }
  });
};

export const extractText = (message: Message): string => {
  return message.blocks.flatMap((block) => (block._tag === 'text' ? [block.text] : [])).join('\n');
};

/** A message's fields without an ECHO identity, as carried between identities. */
export type Data = Obj.MakeProps<typeof Message>;

const MessageSchema = Type.getSchema(Message);

/** Qualifies a ref to a stored object with its space, since a relative ref resolves against the reader's own space. */
const toAbsoluteRef = (ref: Ref.Unknown): Ref.Unknown => {
  const target = ref.target;
  return target && Obj.getDatabase(target) ? Ref.fromURI(Obj.getURI(target, { prefer: 'absolute' })) : ref;
};

/**
 * Encodes a message as JSON with its Effect Schema, for transport (e.g., an inbox payload).
 * Refs to stored objects are written as absolute (`echo://<spaceId>/<objectId>`) URIs.
 */
export const encodeJson = (message: Message): string =>
  JSON.stringify(
    Schema.encodeUnknownSync(MessageSchema)(
      deepMapValues({ ...message }, (value, recurse) => (Ref.isRef(value) ? toAbsoluteRef(value) : recurse(value))),
    ),
  );

/**
 * Decodes {@link encodeJson} output into message data; the sender's object id is dropped, since
 * the recipient stores its own copy.
 */
export const decodeJson = (json: string): Option.Option<Data> => {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return Option.none();
  }
  return Schema.decodeUnknownOption(MessageSchema)(value).pipe(Option.map(({ id: _id, ...data }) => data));
};
