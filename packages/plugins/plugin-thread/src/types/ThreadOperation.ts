//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Key, Obj, Ref, Type } from '@dxos/echo';
import { Actor, Channel, Message, Person } from '@dxos/types';

export const CreateChannel = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.createChannel'),
    name: 'Create Channel',
    icon: 'ph--hash--regular',
  },
  services: [Database.Service, Capability.Service],
  input: Schema.Struct({
    spaceId: Key.SpaceId,
    name: Schema.optional(Schema.String),
    /** Backend provider id; defaults to the local feed backend. */
    kind: Schema.optional(Schema.String),
    /** Per-backend create options passed to the provider's makeConfig. */
    options: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
  }),
  output: Schema.Struct({
    object: Type.getSchema(Channel.Channel),
  }),
});

export const AppendChannelMessage = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.appendChannelMessage'),
    name: 'Append Channel Message',
    icon: 'ph--chat-text--regular',
  },
  // Note: Database.Service is provided inside the handler from space.db, not at the
  // operation level — the runtime can't fulfill it without a space context.
  services: [Capability.Service],
  input: Schema.Struct({
    channel: Type.getSchema(Channel.Channel),
    sender: Actor.Actor,
    text: Schema.String,
    parentMessage: Schema.optional(Obj.ID).annotate({ description: 'The message this one replies to.' }),
    repliedTo: Schema.optional(Schema.String).annotate({ description: 'DID of the author of `parentMessage`.' }),
  }),
  output: Schema.Void,
});

/** Puts an emoji on a channel's message for `sender`, or takes it off. It alerts nobody. */
export const SetReaction = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.setReaction'),
    name: 'Set Reaction',
    icon: 'ph--smiley--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    channel: Type.getSchema(Channel.Channel),
    sender: Actor.Actor,
    message: Obj.ID.annotate({ description: 'The message reacted to.' }),
    emoji: Schema.String,
    removed: Schema.optional(Schema.Boolean).annotate({ description: 'Takes the reaction off again.' }),
  }),
  output: Schema.Void,
});

/** Replaces the text of a message in a channel. It alerts nobody. */
export const UpdateMessage = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.updateMessage'),
    name: 'Update Message',
    icon: 'ph--pencil-simple--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    channel: Type.getSchema(Channel.Channel),
    message: Type.getSchema(Message.Message),
    text: Schema.String,
  }),
  output: Schema.Void,
});

/** Removes a message from a channel. */
export const DeleteMessage = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.deleteMessage'),
    name: 'Delete Message',
    icon: 'ph--trash--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    channel: Type.getSchema(Channel.Channel),
    message: Type.getSchema(Message.Message),
  }),
  output: Schema.Void,
}).pipe(Operation.mutation('destructive'));

/**
 * Alerts the space members a chat message mentions as `@name`, and the one it replies to, through their inboxes; its
 * author is never alerted.
 */
export const SendMessageAlerts = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.sendMessageAlerts'),
    name: 'Send Message Alerts',
    icon: 'ph--bell-ringing--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    subject: Ref.Ref(Obj.Unknown).annotate({ description: 'What the alert opens: the channel, or the thread.' }),
    text: Schema.String.annotate({ description: 'The text of the message.' }),
    repliedTo: Schema.optional(Schema.String).annotate({ description: 'DID of the author the message replies to.' }),
  }),
  output: Schema.Void,
});

/**
 * Has the assistant reply to a chat message that mentions it by name, in the chat, where everyone sees it. Runs on the
 * device of whoever sent the message; any other message, and a chat kept outside Composer, gets no reply.
 */
export const AnswerMention = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.answerMention'),
    name: 'Answer Mention',
    icon: 'ph--sparkle--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    chat: Ref.Ref(Obj.Unknown).annotate({ description: 'The channel or thread the message is in.' }),
    message: Obj.ID,
    context: Schema.optional(Ref.Ref(Obj.Unknown)).annotate({ description: 'What the chat is about, e.g. a meeting.' }),
  }),
  output: Schema.Void,
});

/**
 * What a backend reports about a message it posted. `properties` are stamped on the copy a caller
 * records locally, so a mirror of that record can tell it was already posted.
 */
export const SendReceipt = Schema.Struct({
  thread: Schema.optional(
    Schema.String.annotate({
      description: 'The thread the message landed in, when the backend resolved it (a DM opened by the first post).',
    }),
  ),
  messageIds: Schema.optional(Schema.Array(Schema.String).annotate({ description: 'Backend ids of the posts.' })),
  properties: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
});

export interface SendReceipt extends Schema.Schema.Type<typeof SendReceipt> {}

/** Whether a backend's connection (a bot gateway, an IRC socket) is up. */
export const ConnectionStatus = Schema.Struct({
  running: Schema.Boolean,
  /** Backend-specific state name, e.g. a gateway's `connecting` or `ready`. */
  state: Schema.optional(Schema.String),
  detail: Schema.optional(Schema.String.annotate({ description: 'A short human-readable summary.' })),
  error: Schema.optional(Schema.String.annotate({ description: 'Why the connection last failed.' })),
});

export interface ConnectionStatus extends Schema.Schema.Type<typeof ConnectionStatus> {}

/** Sends text to a channel, or to a thread inside it, through the channel's backend. */
export const SendToChannel = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.sendToChannel'),
    name: 'Send to channel',
    description: "Sends a message to a channel, or to a thread inside it, through the channel's backend.",
    icon: 'ph--paper-plane-tilt--regular',
  },
  services: [Database.Service, Capability.Service],
  input: Schema.Struct({
    channel: Ref.Ref(Channel.Channel).annotate({ description: 'The channel to send to.' }),
    thread: Schema.optional(
      Schema.String.annotate({ description: 'A backend-scoped thread id (a Discord thread or DM channel id).' }),
    ),
    text: Schema.String.annotate({ description: 'The message.' }),
  }),
  output: Schema.Struct({
    delivered: Schema.Boolean,
    ...SendReceipt.fields,
    reason: Schema.optional(Schema.String.annotate({ description: 'Why the message was not delivered.' })),
  }),
});

/** Deletes a thread inside a channel through the channel's backend (a Discord thread, for everyone in it). */
export const DeleteThread = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.delete'),
    name: 'Delete thread',
    description: "Deletes a thread inside a channel, for everyone in it, through the channel's backend.",
    icon: 'ph--trash--regular',
  },
  services: [Database.Service, Capability.Service],
  input: Schema.Struct({
    channel: Ref.Ref(Channel.Channel).annotate({ description: 'The channel the thread is in.' }),
    thread: Schema.String.annotate({ description: 'A backend-scoped thread id (a Discord thread id).' }),
  }),
  output: Schema.Struct({
    deleted: Schema.Boolean,
    reason: Schema.optional(Schema.String.annotate({ description: 'Why the thread was not deleted.' })),
  }),
}).pipe(Operation.mutation('destructive'));

/** Opens (or finds) a direct conversation with a person through the channel's account. */
export const OpenDirect = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.openDirect'),
    name: 'Open direct conversation',
    description:
      "Opens a direct conversation (a DM) with a person through the channel's account; returns its thread id.",
    icon: 'ph--user-circle--regular',
  },
  services: [Database.Service, Capability.Service],
  input: Schema.Struct({
    channel: Ref.Ref(Channel.Channel).annotate({ description: 'The channel whose account sends the direct message.' }),
    person: Ref.Ref(Person.Person).annotate({ description: 'The person to reach.' }),
  }),
  output: Schema.Struct({
    thread: Schema.optional(
      Schema.String.annotate({ description: 'The direct thread id; pass it to sendToChannel as `thread`.' }),
    ),
    reason: Schema.optional(Schema.String.annotate({ description: 'Why the person cannot be reached directly.' })),
  }),
});

/** A channel backend's own operations (see {@link backendOperations}); `S` names the extra services its handlers use. */
export type BackendOperations<S = never> = {
  Send: Operation.Definition<
    Operation.Definition.Input<typeof SendToChannel>,
    Operation.Definition.Output<typeof SendToChannel>,
    Database.Service | Capability.Service | S
  >;
  OpenDirect: Operation.Definition<
    Operation.Definition.Input<typeof OpenDirect>,
    Operation.Definition.Output<typeof OpenDirect>,
    Database.Service | Capability.Service | S
  >;
};

/**
 * The key a channel backend's plugin declares one of its {@link backendOperations} under: a kind
 * `<root>.channel.backend.<name>` gives `<root>.operation.<name>.<verb>`.
 */
const backendOperationKey = (kind: string, verb: 'sendToChannel' | 'openDirect') =>
  DXN.make(`${kind.replace('.channel.backend.', '.operation.')}.${verb}`);

/**
 * Stand-ins for the operations a channel backend's own plugin declares and handles for its `kind` (keyed by
 * {@link backendOperationKey}), with SendToChannel's and OpenDirect's input and output. SendToChannel and
 * OpenDirect invoke them where the backend's capability is not visible, as on EDGE, where each plugin bundle runs
 * alone and shares definitions but not capabilities; the host routes the call to the plugin that handles the key.
 */
export const backendOperations = (kind: string): BackendOperations => ({
  Send: Operation.make({
    meta: {
      // The literal lives where the backend's plugin declares the operation, which is what the rule protects.
      // eslint-disable-next-line @dxos/rules/operation-key-shape
      key: backendOperationKey(kind, 'sendToChannel'),
      name: 'Send through the channel backend',
    },
    services: [Database.Service, Capability.Service],
    input: SendToChannel.input,
    output: SendToChannel.output,
  }),
  OpenDirect: Operation.make({
    meta: {
      // As for Send: the literal lives with the backend's own declaration.
      // eslint-disable-next-line @dxos/rules/operation-key-shape
      key: backendOperationKey(kind, 'openDirect'),
      name: 'Open a direct conversation through the channel backend',
    },
    services: [Database.Service, Capability.Service],
    input: OpenDirect.input,
    output: OpenDirect.output,
  }),
});

/** Starts the channel's connection (or reconfigures a running one). */
export const ConnectChannel = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.connectChannel'),
    name: 'Connect channel',
    description: "Starts the channel backend's connection, e.g. a bot gateway.",
    icon: 'ph--play--regular',
  },
  services: [Database.Service, Capability.Service],
  input: Schema.Struct({
    channel: Ref.Ref(Channel.Channel).annotate({ description: 'The channel to connect.' }),
  }),
  output: Schema.Struct({ status: ConnectionStatus }),
});

/** Stops the channel's connection. */
export const DisconnectChannel = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.disconnectChannel'),
    name: 'Disconnect channel',
    description: "Stops the channel backend's connection.",
    icon: 'ph--stop--regular',
  },
  services: [Database.Service, Capability.Service],
  input: Schema.Struct({
    channel: Ref.Ref(Channel.Channel).annotate({ description: 'The channel to disconnect.' }),
  }),
  output: Schema.Struct({ status: ConnectionStatus }),
});

/** Reports the channel's connection status. */
export const GetChannelStatus = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.thread.getChannelStatus'),
    name: 'Get channel status',
    description: "Reports whether the channel backend's connection is up.",
    icon: 'ph--pulse--regular',
  },
  services: [Database.Service, Capability.Service],
  input: Schema.Struct({
    channel: Ref.Ref(Channel.Channel).annotate({ description: 'The channel to report on.' }),
  }),
  output: Schema.Struct({ status: ConnectionStatus }),
});
