//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Option from 'effect/Option';

import type * as Trajectory from '@dxos/compute/Trajectory';
import { Annotation } from '@dxos/echo';
import { type Message } from '@dxos/types';

import * as Addressing from '../process/Addressing.ts';

/**
 * How long a turn counts as being worked on with no reply: the participant process gives a hand-off this long before
 * it cuts it short (`HANDOFF_WAIT`), so a turn older than that has no reply coming.
 */
export const WORKING_TIMEOUT_MS = 120_000;

/** What the agent is doing in the call: waiting for a line addressed to it, or working on one. */
export type Status = 'listening' | 'working';

/** A turn the agent took and has not answered. */
export type Turn = {
  /** The id of the prompt the agent's session queued for the turn. */
  readonly id: string;
  /** The transcript lines the turn was made of; the agent's reply names one of them. */
  readonly lines: readonly string[];
  /** When the agent took the turn, in epoch milliseconds. */
  readonly started: number;
};

/** The turns the agent is working on, oldest first. */
export type State = { readonly turns: readonly Turn[] };

export const initial: State = { turns: [] };

/** The agent took a turn: `prompt` is the hand-off its session queued (see `AgentActivity.isHandOff`). */
export const handOff = (state: State, prompt: Trajectory.Event, now: number): State => {
  if (state.turns.some((turn) => turn.id === prompt.id)) {
    return state;
  }
  const properties = prompt.payload._tag === 'message' ? (prompt.payload.properties ?? {}) : {};
  const lines = Annotation.getDictionary(properties, Addressing.PromptSourceAnnotation).pipe(
    Option.map((source) => source.lines),
    Option.getOrElse((): readonly string[] => []),
  );
  return { turns: [...state.turns, { id: prompt.id, lines, started: now }] };
};

/**
 * The agent replied: the turn whose line the reply answers is done, or the oldest when the reply names none or one
 * this device never saw taken.
 */
export const reply = (state: State, message: Message.Message): State => {
  const replyTo: unknown = message.properties?.meeting?.replyTo;
  const answered = state.turns.findIndex((turn) => typeof replyTo === 'string' && turn.lines.includes(replyTo));
  const index = answered === -1 ? 0 : answered;
  return { turns: state.turns.filter((_turn, position) => position !== index) };
};

/** When the turn stops counting as being worked on, in epoch milliseconds. */
const expiryOf = (turn: Turn): number => turn.started + WORKING_TIMEOUT_MS;

/** Drops the turns no reply is coming for any more. */
export const expire = (state: State, now: number): State => {
  const turns = state.turns.filter((turn) => expiryOf(turn) > now);
  return turns.length === state.turns.length ? state : { turns };
};

export const status = (state: State): Status => (state.turns.length > 0 ? 'working' : 'listening');

/** When the next turn expires, for a timer; nothing while the agent is only listening. */
export const nextExpiry = (state: State): number | undefined =>
  state.turns.length > 0 ? Math.min(...state.turns.map(expiryOf)) : undefined;
