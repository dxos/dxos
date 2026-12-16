//
// Copyright 2026 DXOS.org
//

import { type Alarm, type Goals } from '@dxos/assistant';
import type * as SlashCommand from '@dxos/assistant-toolkit/SlashCommand';
import { type Event } from '@dxos/async';
import type * as Agent from '@dxos/compute/Agent';
import type * as Reducer from '@dxos/compute/Reducer';
import { type Database } from '@dxos/echo';
import { createContext } from '@dxos/react-hooks';
import { type ChatThreadController, type ThreadLane } from '@dxos/react-ui-assistant';
import { type MessageRange } from '@dxos/react-ui-feed';
import { type Message } from '@dxos/types';

import { type ChatModel } from '../../chat-model/index.ts';
import { type ChatDrawer, type ChatEvent } from './events.ts';

/**
 * Wall-clock timestamps for the most-recent (or in-flight) request, lifted out of
 * `ChatStreamStatus` so the elapsed value survives across re-mounts triggered when wire's
 * drip queue toggles `wireDrainingEffect` (which removes/restores the footer block widget).
 * `endedAt` is `null` while the request is still active.
 */
export type ChatRequestTiming = {
  startedAt: number;
  endedAt: number | null;
};

/**
 * What the chat's parts act through: handles that hold still for the life of the chat. Kept apart
 * from {@link ChatThreadContextValue}, which changes with every streamed block — a consumer
 * re-renders whenever its context does, so the toolbar, the composer and the checklist re-rendered
 * per block of every turn when the two were one context.
 */
export type ChatContextValue = {
  debug?: boolean;
  event: Event<ChatEvent>;
  db?: Database.Database;
  chat?: Agent.Session;
  /** Undefined while the chat model is still opening; the chat renders from the feed meanwhile. */
  chatModel?: ChatModel;
  readonly?: boolean;
  /** Whether the conversation has begun; a boolean, so it changes once rather than per message. */
  started: boolean;
  /** How many prompts wait behind the running turn; a count, so it changes per enqueue rather than per block. */
  queueSize: number;
  setController: (controller: ChatThreadController | null) => void;
  setVisibleRange: (range: MessageRange | undefined) => void;
  /** The `/` commands submit runs: what plugins contribute, then one per skill. */
  slashCommands: readonly SlashCommand.SlashCommand[];
  /** The drawer open above the prompt, if any. */
  drawer?: ChatDrawer;
  setDrawer: (drawer?: ChatDrawer) => void;
};

/** What the chat currently shows: the projected thread and the state that moves with it. */
export type ChatThreadContextValue = {
  messages: Message.Message[];
  /** How many rows at the end of `messages` are prompts the agent has not taken up yet. */
  tail: number;
  /** The lane of each row shown in a lane's gutter, when the chat ran several requests at once. */
  lanes?: ReadonlyMap<string, ThreadLane>;
  /** The chat's forks, shown as markers at the messages they fork at. */
  forks?: readonly Reducer.Lane[];
  /** Alarms still waiting to fire, earliest first. */
  alarms: Alarm.Alarm[];
  /** Alarms that have woken the agent since the last user prompt. */
  selfWakes: number;
  /** The goals the agent keeps for the chat; none unless it runs with goals. */
  goals?: readonly Goals.Goal[];
  requestTiming: ChatRequestTiming | null;
  /** The thread's controller, shared between `Agent.Thread` and `Agent.Outline`. */
  controller: ChatThreadController | null;
  /** The visible index range, published by `Agent.Thread` as the reader scrolls. */
  visibleRange?: MessageRange;
};

// Internal: not re-exported from `Chat/index.ts`. Accessed by sibling components in this
// package (e.g. `ChatStreamStatus`) without dragging in `Agent.tsx`'s heavy transitive
// imports (transcription, etc.).
export const [ChatContextProvider, useChatContext] = createContext<ChatContextValue>('Chat');

export const [ChatThreadContextProvider, useChatThreadContext] = createContext<ChatThreadContextValue>('ChatThread');

/**
 * Report path for agent-requested surfaces rendered inside the thread (`<surface>` blocks): a
 * completed inline flow (a connector authorized, a plugin enabled) has to reach the agent, which
 * otherwise waits on a click it never observes. `submit` posts the report as an ordinary user turn.
 */
export type ChatReportContextValue = {
  submit: (text: string) => void;
};

// Defaulted (unlike `ChatContext`) so a surface rendered outside a chat — a storybook, a standalone
// preview — drops its report instead of throwing.
export const [ChatReportContextProvider, useChatReportContext] = createContext<ChatReportContextValue>('ChatReport', {
  submit: () => {},
});
