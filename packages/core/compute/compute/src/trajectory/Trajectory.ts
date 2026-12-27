//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Feed, Obj, Ref, Type } from '@dxos/echo';
import { IdentityDid } from '@dxos/keys';
import { ContentBlock, Message as TypesMessage } from '@dxos/types';

import * as Skill from '../types/Skill.ts';

/**
 * Id of an earlier event in the same log; events reference each other by id because they are never mutated.
 */
export const EventId = Obj.ID;
export type EventId = Schema.Schema.Type<typeof EventId>;

/**
 * A thread (or turn) is a branch of the conversation's feed: its opener is the branch's base, and every event written
 * in it continues the branch. The main thread is the root branch, which has no id.
 */
export const ThreadId = Feed.BranchId;
export type ThreadId = Schema.Schema.Type<typeof ThreadId>;

//
// Sender
//

/**
 * `event` marks content from outside the conversation (alarm, webhook, email, background result), which the model
 * sees as a synthetic user turn rather than as something a person typed.
 */
export const Role = Schema.Literals(['user', 'assistant', 'tool', 'event']);
export type Role = Schema.Schema.Type<typeof Role>;

export const Sender = Schema.Struct({
  role: Role,
  /** Writer's identity, which tells participants apart in a multi-tenant chat. */
  identity: Schema.optional(IdentityDid),
  /** Object the sender stands for when it is not a person (agent session, service, hook). */
  subject: Schema.optional(Ref.Ref(Obj.Unknown)),
  name: Schema.optional(Schema.String),
});
export type Sender = Schema.Schema.Type<typeof Sender>;

//
// Content
//

/**
 * Content seen by the model, attributed by the event's `sender`. A user message stays out of the prompt until a
 * {@link PromptConsume} names it, so a prompt typed mid-turn never lands inside a prefix already sent.
 */
export const Message = Schema.TaggedStruct('message', {
  blocks: Schema.Array(ContentBlock.Any),
  /** Files or objects attached alongside the blocks, as on `Message.Message`. */
  attachments: Schema.optional(Schema.Array(TypesMessage.Attachment)),
  /**
   * `Message.Message`'s properties, carried so a message converts both ways; a channel backend's post receipt lives
   * here (e.g. `discord.messageId`), which tells a mirror the message is already posted.
   */
  properties: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
});
export type Message = Schema.Schema.Type<typeof Message>;

//
// Turn
//

export const Usage = Schema.Struct({
  inputTokens: Schema.optional(Schema.Number),
  outputTokens: Schema.optional(Schema.Number),
  cacheReadTokens: Schema.optional(Schema.Number),
  cacheWriteTokens: Schema.optional(Schema.Number),
});
export type Usage = Schema.Schema.Type<typeof Usage>;

/**
 * What a thread or turn could see when it started: the parent thread up to and including `event`.
 */
export const ThreadOrigin = Schema.Struct({
  /** Feed of another conversation; absent for the current one. */
  feed: Schema.optional(Ref.Ref(Feed.Feed)),
  /** Parent thread; absent for the main thread. */
  thread: Schema.optional(ThreadId),
  /**
   * Last event of the parent that was visible: the last event the writer had folded when it wrote the opener, so an
   * event that syncs in afterwards stays out of what the thread saw.
   */
  event: EventId,
});
export type ThreadOrigin = Schema.Schema.Type<typeof ThreadOrigin>;

/**
 * Start of one model request: the base of the turn's own branch, so every event the turn produces continues that
 * branch, and `turnEnd` (the branch's last event) merges the turn into its parent.
 */
export const TurnBegin = Schema.TaggedStruct('turnBegin', {
  /** Model DXN, as `SessionConfig.model` stores it; absent when the writer does not choose the model. */
  model: Schema.optional(DXN.Schema),
  /** What the turn saw; absent when it started on an empty log. */
  from: Schema.optional(ThreadOrigin),
});
export type TurnBegin = Schema.Schema.Type<typeof TurnBegin>;

/** Ends the turn whose branch it is written on. */
export const TurnEnd = Schema.TaggedStruct('turnEnd', {
  finishReason: ContentBlock.FinishReason,
  usage: Schema.optional(Usage),
  error: Schema.optional(Schema.String),
});
export type TurnEnd = Schema.Schema.Type<typeof TurnEnd>;

//
// Prompt queue (pending = user messages with no consume or cancel).
//

/**
 * The agent took a user message into its next turn; the message enters the prompt at this event's position.
 */
export const PromptConsume = Schema.TaggedStruct('promptConsume', {
  message: EventId,
});
export type PromptConsume = Schema.Schema.Type<typeof PromptConsume>;

export const PromptCancel = Schema.TaggedStruct('promptCancel', {
  message: EventId,
});
export type PromptCancel = Schema.Schema.Type<typeof PromptCancel>;

//
// Context
//

const ContextDelta = {
  skills: Schema.Array(Ref.Ref(Skill.Skill)),
  objects: Schema.Array(Ref.Ref(Obj.Unknown)),
  /**
   * Connections whose MCP server the conversation turns on (`contextBind`) or off (`contextUnbind`); one never
   * named follows the space default.
   */
  connections: Schema.optional(Schema.Array(Ref.Ref(Obj.Unknown))),
};

export const ContextBind = Schema.TaggedStruct('contextBind', ContextDelta);
export type ContextBind = Schema.Schema.Type<typeof ContextBind>;

export const ContextUnbind = Schema.TaggedStruct('contextUnbind', ContextDelta);
export type ContextUnbind = Schema.Schema.Type<typeof ContextUnbind>;

//
// Alarms
//

export const AlarmSet = Schema.TaggedStruct('alarmSet', {
  /** Epoch milliseconds. */
  wakeAt: Schema.Number,
  message: Schema.optional(Schema.String),
});
export type AlarmSet = Schema.Schema.Type<typeof AlarmSet>;

export const AlarmCancel = Schema.TaggedStruct('alarmCancel', {
  alarm: EventId,
});
export type AlarmCancel = Schema.Schema.Type<typeof AlarmCancel>;

export const AlarmFire = Schema.TaggedStruct('alarmFire', {
  alarm: EventId,
});
export type AlarmFire = Schema.Schema.Type<typeof AlarmFire>;

//
// Background tools
//

/**
 * A tool call that outlived its turn; its result arrives later as {@link ToolDeliver}.
 */
export const ToolBackground = Schema.TaggedStruct('toolBackground', {
  toolCallId: Schema.String,
  /** Process running the call. */
  pid: Schema.optional(Schema.String),
});
export type ToolBackground = Schema.Schema.Type<typeof ToolBackground>;

export const ToolDeliver = Schema.TaggedStruct('toolDeliver', {
  toolCallId: Schema.String,
  result: ContentBlock.ToolResult,
});
export type ToolDeliver = Schema.Schema.Type<typeof ToolDeliver>;

//
// Hooks
//

export const HookKind = Schema.Literals(['inline', 'background', 'agentic']);
export type HookKind = Schema.Schema.Type<typeof HookKind>;

export const HookBegin = Schema.TaggedStruct('hookBegin', {
  hook: Schema.String,
  kind: HookKind,
  /** Thread an agentic hook runs in. */
  thread: Schema.optional(ThreadId),
});
export type HookBegin = Schema.Schema.Type<typeof HookBegin>;

export const HookEnd = Schema.TaggedStruct('hookEnd', {
  begin: EventId,
  /** Output of an inline hook, which the model sees. */
  blocks: Schema.optional(Schema.Array(ContentBlock.Any)),
  error: Schema.optional(Schema.String),
});
export type HookEnd = Schema.Schema.Type<typeof HookEnd>;

//
// Compaction
//

/**
 * Replaces the inclusive range `from`..`to` with `summary` in the prompt of every thread that holds all of it, whichever
 * thread the event is written in; the events themselves stay in the log. An end that names an earlier `compact` means
 * the end of what that one covers.
 */
export const Compact = Schema.TaggedStruct('compact', {
  from: EventId,
  to: EventId,
  summary: Schema.Array(ContentBlock.Any),
  /** Threads whose merged entries the range holds; a thread still running is never in it. */
  closure: Schema.optional(Schema.Array(ThreadId)),
});
export type Compact = Schema.Schema.Type<typeof Compact>;

/**
 * A person's answer to a `request` block an agent asked in an earlier message; the message itself never changes.
 */
export const RequestResolve = Schema.TaggedStruct('requestResolve', {
  message: EventId,
  requestId: Schema.String,
  resolution: Schema.Struct({
    outcome: Schema.Literals(['selected', 'cancelled']),
    optionId: Schema.optional(Schema.String),
  }),
});
export type RequestResolve = Schema.Schema.Type<typeof RequestResolve>;

/**
 * Discards the main thread from `from` on: its prompt entries and thread items go, the events stay in the log.
 */
export const Rewind = Schema.TaggedStruct('rewind', {
  /** First event discarded. */
  from: EventId,
});
export type Rewind = Schema.Schema.Type<typeof Rewind>;

/**
 * Continues another conversation: its prompt up to `from.event` precedes this feed's main thread.
 */
export const Fork = Schema.TaggedStruct('fork', {
  from: ThreadOrigin,
});
export type Fork = Schema.Schema.Type<typeof Fork>;

//
// Threads
//

/**
 * `light` is a fork of main that also starts with a transcript of each thread still running beside it (its
 * `siblings`), so a prompt sent while the agent works runs in parallel with that work.
 */
export const ThreadMode = Schema.Literals(['fork', 'fresh', 'light']);
export type ThreadMode = Schema.Schema.Type<typeof ThreadMode>;

/**
 * Opens a thread: the base of its own branch, whose id is the thread's; the event's `sender` owns the thread.
 */
export const ThreadOpen = Schema.TaggedStruct('threadOpen', {
  mode: ThreadMode,
  /** Where a `fork` or `light` thread branches from; a `fresh` thread starts with no history. */
  from: Schema.optional(ThreadOrigin),
  purpose: Schema.optional(Schema.String),
  /** `light` only: threads (or turns on main) still running when it opened, whose work it starts with. */
  siblings: Schema.optional(Schema.Array(ThreadId)),
});
export type ThreadOpen = Schema.Schema.Type<typeof ThreadOpen>;

export const MergeMode = Schema.Literals(['raw', 'summary']);
export type MergeMode = Schema.Schema.Type<typeof MergeMode>;

/** Joins the thread whose branch it is written on to its parent. */
export const ThreadMerge = Schema.TaggedStruct('threadMerge', {
  mode: MergeMode,
  summary: Schema.optional(Schema.Array(ContentBlock.Any)),
});
export type ThreadMerge = Schema.Schema.Type<typeof ThreadMerge>;

/**
 * A turn waits for another thread to end before it continues; written in the waiting turn's thread.
 */
export const ThreadWait = Schema.TaggedStruct('threadWait', {
  on: ThreadId,
});
export type ThreadWait = Schema.Schema.Type<typeof ThreadWait>;

export const ThreadStatus = Schema.Literals(['completed', 'failed', 'cancelled']);
export type ThreadStatus = Schema.Schema.Type<typeof ThreadStatus>;

/** Ends the thread whose branch it is written on without merging it. */
export const ThreadClose = Schema.TaggedStruct('threadClose', {
  status: ThreadStatus,
});
export type ThreadClose = Schema.Schema.Type<typeof ThreadClose>;

//
// Config
//

export const ModelChange = Schema.TaggedStruct('modelChange', {
  model: DXN.Schema,
});
export type ModelChange = Schema.Schema.Type<typeof ModelChange>;

//
// Escape hatch
//

/**
 * Extension-defined event; `blocks` reach the model only when `visible` is set.
 */
export const Custom = Schema.TaggedStruct('custom', {
  /** Namespaced extension type (e.g. `org.example.checkpoint`). */
  type: Schema.String,
  visible: Schema.Boolean,
  data: Schema.optional(Schema.Unknown),
  blocks: Schema.optional(Schema.Array(ContentBlock.Any)),
});
export type Custom = Schema.Schema.Type<typeof Custom>;

export const Payload = Schema.Union([
  Message,
  TurnBegin,
  TurnEnd,
  PromptConsume,
  PromptCancel,
  ContextBind,
  ContextUnbind,
  AlarmSet,
  AlarmCancel,
  AlarmFire,
  ToolBackground,
  ToolDeliver,
  HookBegin,
  HookEnd,
  Compact,
  RequestResolve,
  Rewind,
  Fork,
  ThreadOpen,
  ThreadMerge,
  ThreadWait,
  ThreadClose,
  ModelChange,
  Custom,
]);
export type Payload = Schema.Schema.Type<typeof Payload>;

export type PayloadTag = Payload['_tag'];

export type PayloadOf<T extends PayloadTag> = Extract<Payload, { _tag: T }>;

//
// Event
//

/**
 * One immutable entry in an agent trajectory; every conversation state (history, queue, alarms, bindings, threads)
 * is a reduction over the feed's events in feed order.
 */
export class Event extends Type.makeObject<Event>(DXN.make('org.dxos.type.trajectory.event', '0.1.0'))(
  Schema.Struct({
    sender: Sender,
    /** ISO timestamp; display only, ordering is by feed position. */
    created: Schema.String.pipe(Annotation.GeneratorAnnotation.set('date.iso8601')),
    payload: Payload,
  }).pipe(Annotation.IconAnnotation.set({ icon: 'ph--path--regular', hue: 'indigo' })),
) {}

/**
 * An event narrowed to one payload kind.
 */
export type EventOf<T extends PayloadTag> = Event & { readonly payload: PayloadOf<T> };

export type MakeProps<T extends Payload = Payload> = {
  /** Set only when converting a record that already has an id, so references to it still resolve. */
  id?: EventId;
  payload: T;
  sender: Sender;
  /** The thread the event is written in: an append continues its branch. Absent for the main thread. */
  thread?: ThreadId;
  created?: string;
};

/**
 * Creates an event (not yet appended to a feed).
 */
export const make = <T extends Payload>({ id, payload, sender, thread, created }: MakeProps<T>): Event =>
  Obj.make(Event, {
    id,
    sender,
    created: created ?? new Date().toISOString(),
    payload,
    // Set at creation: putting it on afterwards opens a change on every event a turn writes.
    ...(thread !== undefined ? { [Obj.Meta]: { keys: [Feed.branchKey(thread)] } } : {}),
  });

/** Branches already read off events: a fold asks for an event's thread several times, and reading meta keys is not free. */
const threads = new WeakMap<Event, ThreadId>();

/**
 * The thread an event belongs to: the branch it was written on, absent for the main thread. An opener (`turnBegin`,
 * `threadOpen`) is the base of its branch, so its thread is the one it opens.
 */
export const threadOf = (event: Event): ThreadId | undefined => {
  const known = threads.get(event);
  if (known !== undefined) {
    return known;
  }
  const thread = Feed.getBranch(event);
  // An event keeps its branch once it has one; an opener has none until its fork is written, so only a found one is kept.
  if (thread !== undefined) {
    threads.set(event, thread);
  }
  return thread;
};

/**
 * Narrows an event by payload tag.
 */
export const is = <T extends PayloadTag>(event: Event, tag: T): event is EventOf<T> => event.payload._tag === tag;
