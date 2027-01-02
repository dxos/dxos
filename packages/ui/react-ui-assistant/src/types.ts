//
// Copyright 2026 DXOS.org
//

// Also exported as the UI-free `./types` entry: a plugin's workerd module consumes `ChatView` and the
// delivery annotation without dragging the package's React surface (and so `@dxos/react-ui`) into a
// non-DOM runtime.

import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { Annotation, Obj } from '@dxos/echo';
import { type Message } from '@dxos/types';

import { widgetTag } from './widget-tag.ts';

/**
 * Which projection of the thread the reader sees. A view is a filter over blocks, applied by the
 * renderer — the model always carries everything.
 *
 * - `summary`: only conversational text (prompts and replies).
 * - `normal`: everything except reasoning.
 * - `thinking`: everything, reasoning included.
 * - `verbose`: everything, opened, with what each block and each turn took and where it was produced.
 * - `debug`: every block, raw fallbacks visible.
 */
export const ChatView = Schema.Union([
  Schema.Literal('normal').annotate({ title: 'Normal' }),
  Schema.Literal('summary').annotate({ title: 'Summary' }),
  Schema.Literal('thinking').annotate({ title: 'Thinking' }),
  Schema.Literal('verbose').annotate({ title: 'Verbose' }),
  Schema.Literal('debug').annotate({ title: 'Debug' }),
]);
export type ChatView = Schema.Schema.Type<typeof ChatView>;

/** Where a block was produced: on a device, or by the agent running on EDGE. */
export type BlockOrigin = 'local' | 'edge';

/** When, for how long and where a block was produced. */
export type BlockInfo = {
  /** ISO time the block was written. */
  readonly created: string;
  /** Milliseconds it took; absent when it cannot be told apart from that of other blocks. */
  readonly duration?: number;
  /** Absent when it is not known. */
  readonly origin?: BlockOrigin;
};

/** The info of each block of a row, in the order of `message.blocks`. */
export type GetBlockInfo = (message: Message.Message) => readonly BlockInfo[];

/** A turn as the agent recorded it. */
export type TurnInfo = {
  readonly id: string;
  /** ISO time the agent began it, which is later than its prompt's when that waited. */
  readonly started: string;
  readonly status: 'running' | 'done' | 'failed';
};

/** The turn a row belongs to; `undefined` when none is recorded, and the rows around it tell. */
export type GetTurn = (message: Message.Message) => TurnInfo | undefined;

/** A fork shown at the answer it forks at. */
export type ForkMarker = {
  readonly id: string;
  /** The fork's purpose, or a fallback the host chooses. */
  readonly label: string;
};

/**
 * What the thread reports outward. Deliberately the same shapes the assistant plugin's event bus
 * speaks, so a host can pipe these straight through.
 */
export type ChatThreadEvent =
  /** A suggestion or select option was chosen — the text is ready to submit. */
  | { type: 'submit'; text: string }
  /** Soft-fork the thread from the given message (the prompt toolbar's rewind). */
  | { type: 'rewind'; id: string }
  /** Fork the conversation at the given answer: a thread of its own that stays apart from main. */
  | { type: 'fork'; id: string }
  /** Open a fork, from its marker at the answer it forks at. */
  | { type: 'open-fork'; thread: string }
  /** Withdraw a prompt the agent has not taken up (its delivery row's remove). */
  | { type: 'remove-prompt'; id: string }
  /** Stop the running turn and send a queued prompt next (its delivery row's send now). */
  | { type: 'send-now'; id: string }
  /** A person chose one of a request block's options (allow or refuse an agent's tool call). */
  | { type: 'respond'; messageId: string; requestId: string; optionId: string }
  /** Run the failed request again (an error row's action). */
  | { type: 'retry' }
  /** Open the account's usage (an error row's action). */
  | { type: 'view-usage' };

/**
 * Where a prompt the reader sent stands on its way to the agent, messenger style.
 *
 * - `sent`: the client holds it (one tick) — shown the moment it is submitted, before anything persists.
 * - `delivered`: the agent's input queue holds it (two ticks); unread until the agent takes it up.
 * - `read`: the agent took it up (two coloured ticks).
 * - `failed`: it never reached the queue; the row offers remove (the agent retries what it receives).
 */
export const DeliveryStatus = Schema.Literals(['sent', 'delivered', 'read', 'failed']);
export type DeliveryStatus = Schema.Schema.Type<typeof DeliveryStatus>;

/**
 * Marks a thread row as a prompt still on its way to the agent. Set only on the transient row the
 * host projects for the thread, never on a persisted message: delivery is a fact about this
 * reader's view of the queue, not about the conversation.
 */
export const DeliveryAnnotation: Annotation.Annotation<DeliveryStatus> = Annotation.make({
  id: 'org.dxos.annotation.delivery',
  schema: DeliveryStatus,
});

/**
 * The row's delivery status, if it has one. Takes any message-shaped value because not every row is an
 * ECHO object: a folded tool run, or a patched streaming copy, is a plain spread, which carries no
 * annotations — and `Annotation.get` throws on one rather than reading it as absent.
 */
export const getDelivery = (message: object): DeliveryStatus | undefined =>
  Obj.isObject(message) || Obj.isSnapshot(message)
    ? Option.getOrUndefined(Annotation.get(message, DeliveryAnnotation))
    : undefined;

/** A row the agent has not taken up yet: it cannot be rewound to, and it can still be removed. */
export const isUnread = (status: DeliveryStatus | undefined): boolean =>
  status === 'sent' || status === 'delivered' || status === 'failed';

/**
 * A lane of a chat that runs several requests at once (light threads): what the thread needs to show a message's lane.
 * A lane that never ran beside another is not given one, so a plain chat looks as it always has.
 */
export type ThreadLane = {
  readonly id: string;
  /** Indicator colour (a theme hue). */
  readonly hue: string;
  readonly title?: string;
  /** Who runs the lane, when it is not the default agent. */
  readonly owner?: string;
  readonly status: 'running' | 'waiting' | 'done' | 'failed';
  /** The lane this one waits for. */
  readonly waitingOn?: { readonly hue: string; readonly title?: string };
  /** ISO time the lane opened. */
  readonly started: string;
  /** Id of the lane's first message: the row that carries its header. */
  readonly first?: string;
};

/** One line of a lane shown compactly: a background lane's tail, or a finished lane's last answer. */
export type LaneLine = { readonly role: string; readonly name?: string; readonly text: string };

/** The tag of a row that stands for lanes working in the background. */
export const LANE_TAG = widgetTag('lane');

/** The data a `<lane>` row (a lane working in the background) carries. */
export type LaneCardData = { readonly lane: ThreadLane; readonly lines: readonly LaneLine[] };

/** The text of a row standing for lanes working in the background, which renders as their cards, side by side. */
export const laneTag = (cards: readonly LaneCardData[]): string =>
  `<${LANE_TAG}>${escapeXml(JSON.stringify(cards))}</${LANE_TAG}>`;

/** A row standing for lanes working in the background (their cards) rather than a message of the conversation. */
export const isLaneRow = (message: Message.Message): boolean =>
  message.blocks.length === 1 &&
  message.blocks[0]._tag === 'text' &&
  message.blocks[0].text.startsWith(`<${LANE_TAG}>`);

/** What the reader can do about an error; each is a {@link ChatThreadEvent} of the same type. */
export const ErrorAction = Schema.Literals(['retry', 'view-usage']);
export type ErrorAction = Schema.Schema.Type<typeof ErrorAction>;

/** A failed request, as the row that ends the thread shows it. The host supplies the labels, already translated. */
export const ErrorRow = Schema.Struct({
  title: Schema.String,
  message: Schema.String,
  actions: Schema.Array(Schema.Struct({ action: ErrorAction, label: Schema.String })),
});
export type ErrorRow = Schema.Schema.Type<typeof ErrorRow>;

/**
 * The tag of an error row, registered by this name: every view draws it, also one that shows other tags as text.
 */
export const ERROR_TAG = widgetTag('host-error');

/** The text of a row standing for a failed request, which renders as its message and the actions it offers. */
export const errorTag = (row: ErrorRow): string => `<${ERROR_TAG}>${escapeXml(JSON.stringify(row))}</${ERROR_TAG}>`;

/** A row standing for a failed request rather than a message of the conversation. */
export const isErrorRow = (message: Message.Message): boolean =>
  message.blocks.length === 1 &&
  message.blocks[0]._tag === 'text' &&
  message.blocks[0].text.startsWith(`<${ERROR_TAG}>`);

/** A row the host adds to the thread, which carries no block info, turn or toolbar of its own. */
export const isHostRow = (message: Message.Message): boolean => isLaneRow(message) || isErrorRow(message);

const escapeXml = (raw: string): string => raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const LaneCards = Schema.Array(
  Schema.Struct({
    lane: Schema.Struct({
      id: Schema.String,
      hue: Schema.String,
      title: Schema.optional(Schema.String),
      owner: Schema.optional(Schema.String),
      status: Schema.Literals(['running', 'waiting', 'done', 'failed']),
      waitingOn: Schema.optional(Schema.Struct({ hue: Schema.String, title: Schema.optional(Schema.String) })),
      started: Schema.String,
      first: Schema.optional(Schema.String),
    }),
    lines: Schema.Array(
      Schema.Struct({ role: Schema.String, name: Schema.optional(Schema.String), text: Schema.String }),
    ),
  }),
);

const decodeLaneCards = Schema.decodeUnknownOption(LaneCards);

/** The cards of a `<lane>` row from its text; none for a malformed row. */
export const parseLaneCards = (text: string | null | undefined): readonly LaneCardData[] => {
  if (!text) {
    return [];
  }
  try {
    return Option.getOrElse(decodeLaneCards(JSON.parse(text)), () => []);
  } catch {
    return [];
  }
};
