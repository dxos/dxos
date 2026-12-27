//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Obj, Ref, Type } from '@dxos/echo';
import * as Markdown from '@dxos/plugin-document/Markdown';
// Person is referenced in Actor.Actor's inferred type; importing it allows TypeScript to name
// it in the emitted .d.ts for AddMessage.
// eslint-disable-next-line unused-imports/no-unused-imports
import { Actor, AnchoredTo, Message, type Person, Thread } from '@dxos/types';

export const Create = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.create'),
    name: 'Create Comment Thread',
    icon: 'ph--chat-text--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    name: Schema.optional(Schema.String),
    anchor: Schema.optional(Schema.String),
    // Character offsets into a markdown document's text (a rich text document's markdown view), converted to
    // the cursor anchor the editor uses; a caller without an editor (an agent) cannot mint cursors itself.
    range: Schema.optional(Schema.Struct({ from: Schema.Number, to: Schema.Number })),
    subject: Obj.Unknown,
    // A first message submits the thread at once, as the composer's send does; without it the thread
    // stays a draft in the companion, which only the UI can reach.
    text: Schema.optional(Schema.String),
    sender: Schema.optional(Actor.Actor),
    /** Branch the comment pertains to (a branch-review comment); undefined = main/unbranched. */
    branch: Schema.optional(Schema.String),
  }),
  output: Schema.Struct({
    threadId: Schema.String,
    // The persisted relation's id when a first message was given, otherwise the draft's.
    anchorId: Schema.String,
  }),
});

/**
 * Suggests a replacement for a range of a markdown document, with the reason, as a comment thread in the comment
 * agent's name: its message holds a change block, which `CollaborationOperation.AcceptChange` applies in place, then
 * the explanation.
 */
export const Suggest = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.suggest'),
    name: 'Suggest Change',
    description: 'Suggests a replacement for a range of a document, with the reason, as a comment from the assistant.',
    icon: 'ph--lightbulb--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    subject: Obj.Unknown,
    range: Schema.Struct({ from: Schema.Number, to: Schema.Number }).annotate({
      description: 'Character offsets of the text to replace in the document.',
    }),
    text: Schema.String.annotate({ description: 'The replacement text.' }),
    explanation: Schema.optional(Schema.String).annotate({ description: 'Why the change is suggested.' }),
  }),
  output: Schema.Struct({
    threadId: Schema.String,
    anchorId: Schema.String,
  }),
});

export const DeleteOutput = Schema.Struct({
  thread: Type.getSchema(Thread.Thread).annotate({ description: 'The deleted comment thread.' }),
  anchor: Type.getSchema(AnchoredTo.AnchoredTo).annotate({ description: 'The deleted anchor.' }),
}).mapFields(Struct.map(Schema.optional));

export type DeleteOutput = Schema.Schema.Type<typeof DeleteOutput>;

export const Delete = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.delete'),
    name: 'Delete Comment Thread',
    icon: 'ph--trash--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    anchor: Type.getSchema(AnchoredTo.AnchoredTo),
    subject: Obj.Unknown,
    thread: Schema.optional(Type.getSchema(Thread.Thread)),
  }),
  output: DeleteOutput,
}).pipe(Operation.mutation('destructive'));

export const Select = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.select'),
    name: 'Select Comment Thread',
    icon: 'ph--check--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    // Optional so callers can clear the active thread (e.g. after delete/close).
    current: Schema.optional(Schema.String),
    // When true (a deliberate click, not cursor movement), also open the comments companion. Done here
    // as a nested operation so the companion-open runs in an operation context — a top-level
    // `invokePromise(UpdateCompanion)` from the editor's event listener did not open the panel.
    reveal: Schema.optional(Schema.Boolean),
  }),
  output: Schema.Void,
});

export const SetResolved = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.setResolved'),
    name: 'Set Resolved',
    icon: 'ph--check-circle--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    thread: Type.getSchema(Thread.Thread),
    // Required: the caller states the status it wants rather than flipping whatever is current.
    resolved: Schema.Boolean,
  }),
  output: Schema.Void,
});

export const AddMessage = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.addMessage'),
    name: 'Add Comment',
    icon: 'ph--chat-text--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    subject: Obj.Unknown,
    anchor: Type.getSchema(AnchoredTo.AnchoredTo),
    sender: Actor.Actor,
    text: Schema.String,
  }),
  output: Schema.Void,
});

/**
 * Sends a comment to the subject's subscribers, other than its author, through the notifications inbox.
 * Does nothing when no inbox sender is loaded.
 */
export const SendNotifications = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.sendNotifications'),
    name: 'Send Comment Notifications',
    icon: 'ph--bell-ringing--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    subject: Ref.Ref(Obj.Unknown).annotate({ description: 'The object the comment thread is anchored to.' }),
    thread: Ref.Ref(Thread.Thread).annotate({ description: 'The comment thread.' }),
    messageId: Obj.ID.annotate({ description: 'The comment to send.' }),
  }),
  output: Schema.Void,
});

/**
 * Subscribes the current identity to an object's comments, or unsubscribes it.
 */
export const SetSubscription = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.setSubscription'),
    name: 'Set Comment Subscription',
    icon: 'ph--bell--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    subject: Obj.Unknown,
    subscribed: Schema.Boolean,
  }),
  output: Schema.Void,
});

export const DeleteMessageOutput = Schema.Struct({
  message: Type.getSchema(Message.Message).annotate({ description: 'The deleted comment message.' }),
}).mapFields(Struct.map(Schema.optional));

export type DeleteMessageOutput = Schema.Schema.Type<typeof DeleteMessageOutput>;

export const DeleteMessage = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.deleteMessage'),
    name: 'Delete Comment',
    icon: 'ph--trash--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    anchor: Type.getSchema(AnchoredTo.AnchoredTo),
    subject: Obj.Unknown,
    message: Type.getSchema(Message.Message).annotate({ description: 'The comment message to delete.' }),
  }),
  output: DeleteMessageOutput,
}).pipe(Operation.mutation('destructive'));

/**
 * Restore a deleted comment thread (inverse of Delete).
 */
export const Restore = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.restore'),
    name: 'Restore Comment Thread',
    icon: 'ph--clock-counter-clockwise--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    thread: Type.getSchema(Thread.Thread).annotate({ description: 'The comment thread to restore.' }),
    anchor: Type.getSchema(AnchoredTo.AnchoredTo).annotate({ description: 'The anchor relation to restore.' }),
  }),
  output: Schema.Void,
});

/**
 * Restore a deleted comment message (inverse of DeleteMessage).
 */
export const RestoreMessage = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.restoreMessage'),
    name: 'Restore Comment',
    icon: 'ph--clock-counter-clockwise--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    anchor: Type.getSchema(AnchoredTo.AnchoredTo).annotate({ description: 'The anchor of the comment thread.' }),
    message: Type.getSchema(Message.Message).annotate({ description: 'The message to restore.' }),
  }),
  output: Schema.Void,
});

export const RespondToThread = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.respondToThread'),
    name: 'Respond to Comment Thread',
    description: 'Runs one comment-thread agent turn against the given comment thread + subject.',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    thread: Ref.Ref(Thread.Thread).annotate({ description: 'The comment thread to respond to.' }),
    subject: Ref.Ref(Obj.Unknown).annotate({ description: 'The object the comment thread is anchored to.' }),
    messageId: Obj.ID.annotate({ description: 'The comment message the agent responds to.' }),
  }),
  output: Schema.Void,
});

export const SetAgentConfig = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.setAgentConfig'),
    name: 'Set Agent Config',
    description: 'Updates thread.agent. Undefined config disables the agent.',
  },
  services: [Database.Service],
  input: Schema.Struct({
    thread: Ref.Ref(Thread.Thread).annotate({ description: 'The comment thread to configure.' }),
    config: Schema.optional(Thread.AgentConfig).annotate({
      description: 'New agent config; omit to disable.',
    }),
  }),
  output: Schema.Void,
});

export const CreateProposals = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.review.createProposals'),
    name: 'Create Proposals',
    description: 'Proposes a set of changes to a document.',
    icon: 'ph--sparkle--regular',
  },
  input: Schema.Struct({
    doc: Ref.Ref(Markdown.Document).annotate({
      description: 'The ID of the document.',
    }),
    diffs: Schema.Array(Schema.String).annotate({
      description: 'The diffs to propose for the document.',
    }),
  }),
  output: Schema.Void,
  services: [Database.Service],
});
