//
// Copyright 2026 DXOS.org
//

import type * as Tool from 'effect/ai/Tool';
import type * as Atom from 'effect/reactivity/Atom';

import * as Role from '@dxos/app-framework/Role';
import { type AiContext } from '@dxos/assistant';
import type * as Agent from '@dxos/compute/Agent';
import type * as Reducer from '@dxos/compute/Reducer';
import type * as Trajectory from '@dxos/compute/Trajectory';
import { type Database } from '@dxos/echo';
import { type Space } from '@dxos/react-client/echo';
import { type ThreadCardProps } from '@dxos/react-ui-assistant';
import { type Message } from '@dxos/types';

/** A chat's messages with the lanes (turns on main, and threads) they were written in. */
export type LaneView = {
  readonly messages: readonly Message.Message[];
  /** Lanes in the order they opened. */
  readonly lanes: readonly Reducer.Lane[];
  /** The lane of each message that belongs to one, by message id. */
  readonly laneOf: ReadonlyMap<string, string>;
};

/** Reactive message atoms of an open chat model, read by context-drawer sections without coupling to `ChatModel`. */
export type ChatDetailsModel = {
  readonly trajectory: Atom.Atom<LaneView>;
  /** Messages streamed since, some of which the trajectory may hold by now. */
  readonly messages: Atom.Atom<readonly Message.Message[]>;
  /** The thread the chat is opened on; main when absent. */
  readonly threadId?: Trajectory.ThreadId;
  /** The tools of the conversation's skills, by name. */
  readonly getTools?: () => Promise<Record<string, Tool.Any>>;
};

/**
 * Role token for surfaces an agent requests inline in the conversation via the `<surface>` content
 * block. `role` selects the concrete surface to render (e.g. `integration-prompt`); `data` carries
 * its payload (e.g. `{ service: 'gmail.com' }`). Plugins contribute renderers by filtering on the
 * inner `role`, which keeps the chat renderer decoupled from the specific surfaces it can host.
 */
export const ChatSurface: Role.Role<{
  role: string;
  data?: Record<string, unknown>;
}> = Role.make('org.dxos.plugin.assistant.role.chatSurface');

/**
 * Role token for the sections of a chat's context drawer, above the prompt. Every contribution is shown:
 * plugin-assistant contributes the chat's context (objects and skills), and a plugin adds its own (a
 * coding plugin's diff, its worktree) by contributing a surface on this role.
 */
export const ChatDetails: Role.Role<{
  chat: Agent.Session;
  /** The chat's space, which a chat not yet stored has no database for. */
  db?: Database.Database;
  context?: AiContext.Binder;
  chatModel?: ChatDetailsModel;
}> = Role.make('org.dxos.plugin.assistant.role.chatDetails');

/**
 * Role token for a lane of a chat shown as a card. Lanes are derived from the feed rather than stored, so this carries
 * the lane itself and not an object; a plugin replaces the card by contributing a surface on this role.
 */
export const ThreadCard: Role.Role<ThreadCardProps> = Role.make('org.dxos.plugin.assistant.role.threadCard');

/**
 * Role token for the read-only inspector of a space's agents, their sessions and the threads of each. It is a surface
 * so that a debugging plugin can show it without importing the chat's internals.
 */
export const SessionInspector: Role.Role<{
  /** The space whose agents and sessions are listed. */
  space: Space;
}> = Role.make('org.dxos.plugin.assistant.role.sessionInspector');
