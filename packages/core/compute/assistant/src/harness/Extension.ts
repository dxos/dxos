//
// Copyright 2026 DXOS.org
//

import type * as Effect from 'effect/Effect';

import type { OpaqueToolkit } from '@dxos/ai';
import type { Database } from '@dxos/echo';
import type { Message } from '@dxos/types';

/** What a turn is for and which of its tools it may call. The tool list sent to the model does not depend on it. */
export type Mode = {
  /** Shown as the turn's owner, e.g. `supervisor`. */
  readonly name: string;
  /** One or two sentences, placed in the conversation when it switches to the mode. */
  readonly instruction: string;
  /** The tools a turn in this mode may call; every tool when absent. */
  readonly allowed?: readonly string[];
};

/** What a turn is about to answer. */
export type Entry = {
  readonly kind: 'prompt' | 'alarm' | 'toolResult';
  /** From outside the agent: a person's prompt, and not one the agent queued for itself. */
  readonly external: boolean;
  readonly message?: Message.Message;
};

/**
 * Opt-in behaviour around the turns of a conversation. The harness calls each extension it was given, in order; every
 * member is optional, so an extension states only what it changes.
 */
export interface Extension {
  readonly name: string;
  /** Tools every turn's list carries; a {@link Mode} says which turn may call them. */
  readonly tools?: OpaqueToolkit.OpaqueToolkit;
  /** The mode of the turn that answers `entry`; the first extension with an opinion decides. */
  readonly route?: (entry: Entry) => Mode | undefined;
  /** Tools that move the turn that calls them to another mode, by tool name; the call's result is the new prompt. */
  readonly switches?: Readonly<Record<string, Mode>>;
  /** Said again after a summary replaced the history; placed in the conversation, never in the system prompt. */
  readonly restate?: Effect.Effect<readonly string[], never, Database.Service>;
  /** Called when the request would end; a prompt answered here continues it instead. */
  readonly requestEnded?: Effect.Effect<string | undefined, never, Database.Service>;
}

/** The note a turn gets when the conversation switches to `mode`. */
export const modeNote = (mode: Mode): string =>
  `Mode: ${mode.name}. ${mode.instruction} ` +
  (mode.allowed ? `Tools available now: ${mode.allowed.join(', ')}.` : 'Every tool is available now.');

/** The result of a call a mode does not allow; undefined when it does. */
export const refusal = (mode: Mode | undefined, tool: string): string | undefined =>
  mode?.allowed === undefined || mode.allowed.includes(tool)
    ? undefined
    : `The tool '${tool}' is not available in ${mode.name} mode, so nothing was called. ` +
      `The tools available now are: ${mode.allowed.join(', ')}.`;
