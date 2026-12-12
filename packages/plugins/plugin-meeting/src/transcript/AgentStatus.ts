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

/** How many answered lines are remembered for a hand-off that arrives after its reply. */
const ANSWERED_LIMIT = 16;

export type State = {
  /** The turns the agent is working on, oldest first. */
  readonly turns: readonly Turn[];
  /** Lines a reply answered before this device saw their turn taken: the two feeds sync independently. */
  readonly answered: readonly string[];
  /** When replies naming no line arrived with no turn to answer, in epoch milliseconds: each answers one hand-off queued before it. */
  readonly unattributed: readonly number[];
};

export const initial: State = { turns: [], answered: [], unattributed: [] };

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
  if (lines.some((line) => state.answered.includes(line))) {
    return { ...state, answered: state.answered.filter((line) => !lines.includes(line)) };
  }
  // The turn began when the prompt was queued, so one delivered late does not show as worked on for longer; a host
  // clock ahead of this device's cannot start it in the future.
  const queued = Date.parse(prompt.created);
  // Strictly after: the agent writes a reply only once its prompt is queued.
  const early = Number.isNaN(queued) ? -1 : state.unattributed.findIndex((replied) => replied > queued);
  if (early !== -1) {
    return { ...state, unattributed: state.unattributed.filter((_replied, position) => position !== early) };
  }
  const started = Number.isNaN(queued) ? now : Math.min(now, queued);
  return { ...state, turns: [...state.turns, { id: prompt.id, lines, started }] };
};

/**
 * The agent replied: the turn whose line the reply answers is done, or the oldest when the reply names none. A reply
 * that answers no known turn is remembered, so its hand-off arriving later does not start a turn: by its line, else by
 * when it was written.
 */
export const reply = (state: State, message: Message.Message): State => {
  const replyTo: unknown = message.properties?.meeting?.replyTo;
  const answered = state.turns.findIndex((turn) => typeof replyTo === 'string' && turn.lines.includes(replyTo));
  if (answered === -1 && typeof replyTo === 'string') {
    return { ...state, answered: [...state.answered, replyTo].slice(-ANSWERED_LIMIT) };
  }
  if (state.turns.length === 0) {
    const replied = Date.parse(message.created);
    return Number.isNaN(replied)
      ? state
      : { ...state, unattributed: [...state.unattributed, replied].slice(-ANSWERED_LIMIT) };
  }
  const index = answered === -1 ? 0 : answered;
  return { ...state, turns: state.turns.filter((_turn, position) => position !== index) };
};

/**
 * Settles the turns that `replies` answer, the agent's replies this device missed while the meeting was unwatched,
 * oldest first: each applied once, as `reply` would, except that a reply naming no line answers the oldest turn it was
 * written after, and a reply to no known turn is not remembered.
 */
export const settle = (state: State, replies: readonly Message.Message[]): State => {
  const turns = replies.reduce<readonly Turn[]>((pending, message) => {
    const replyTo: unknown = message.properties?.meeting?.replyTo;
    const written = Date.parse(message.created);
    const index =
      typeof replyTo === 'string'
        ? pending.findIndex((turn) => turn.lines.includes(replyTo))
        : pending.findIndex((turn) => turn.started <= written);
    return index === -1 ? pending : pending.filter((_turn, position) => position !== index);
  }, state.turns);
  return turns.length === state.turns.length ? state : { ...state, turns };
};

/** When the turn stops counting as being worked on, in epoch milliseconds. */
const expiryOf = (turn: Turn): number => turn.started + WORKING_TIMEOUT_MS;

/** Drops the turns no reply is coming for any more, and the replies too old for a hand-off still to arrive. */
export const expire = (state: State, now: number): State => {
  const turns = state.turns.filter((turn) => expiryOf(turn) > now);
  const unattributed = state.unattributed.filter((replied) => replied + WORKING_TIMEOUT_MS > now);
  return turns.length === state.turns.length && unattributed.length === state.unattributed.length
    ? state
    : { ...state, turns, unattributed };
};

export const status = (state: State): Status => (state.turns.length > 0 ? 'working' : 'listening');

/** When the next turn expires, for a timer; nothing while the agent is only listening. */
export const nextExpiry = (state: State): number | undefined =>
  state.turns.length > 0 ? Math.min(...state.turns.map(expiryOf)) : undefined;

/**
 * The meeting a device's call is for, which the agent's tile and cues follow: the room's own meeting, else the one the
 * call shares as its activity; none when the device is in no call.
 */
export const callMeeting = <T>(joined: boolean, room: T | undefined, active: T | undefined): T | undefined =>
  joined ? (room ?? active) : undefined;
