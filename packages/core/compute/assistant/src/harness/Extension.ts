//
// Copyright 2026 DXOS.org
//

import type * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';

import type { OpaqueToolkit } from '@dxos/ai';
import type * as Agent from '@dxos/compute/Agent';
import type * as MachineService from '@dxos/compute/MachineService';
import type * as Workspace from '@dxos/compute/Workspace';
import type { Database, Feed } from '@dxos/echo';
import { Message } from '@dxos/types';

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

/** When an extension is asked what to restate: as a turn begins, or after a summary replaced the history. */
export type RestateReason = 'began' | 'compacted';

/**
 * Opt-in behaviour around the turns of a conversation. The harness calls each extension it was given, in order; every
 * member is optional, so an extension states only what it changes.
 */
export interface Extension {
  /** Unique among the session's extensions; named in the notes {@link restate} places. */
  readonly name: string;
  /** Tools every turn's list carries; a {@link Mode} says which turn may call them. */
  readonly tools?: OpaqueToolkit.OpaqueToolkit;
  /** The mode of the turn that answers `entry`; the first extension with an opinion decides. */
  readonly route?: (entry: Entry) => Mode | undefined;
  /** Tools that move the turn that calls them to another mode, by tool name; the call's result is the new prompt. */
  readonly switches?: Readonly<Record<string, Mode>>;
  /**
   * What the model has to have in view, placed in the conversation and never in the system prompt. As a turn begins, a
   * text already in the conversation the turn sees is left out, so an extension answers the same text every time and
   * it is said once, then again only when it changes or a summary replaced it. No texts withdraws what it said before;
   * `undefined` leaves that as it is, for an extension that has nothing to add or cannot tell now.
   */
  readonly restate?: (reason: RestateReason) => Effect.Effect<readonly string[] | undefined, never, Database.Service>;
  /**
   * Called when the request would end; a prompt answered here continues it instead, so an extension has to stop
   * answering once its prompts change nothing.
   */
  readonly requestEnded?: Effect.Effect<string | undefined, never, Database.Service>;
}

/** What an extension is built from. */
export type Context = {
  readonly chat: Agent.Session;
  readonly feed: Feed.Feed;
  /** The machines the session's process can reach; absent where its runtime has none. */
  readonly machines?: MachineService.Service;
  /**
   * The folder the session works in and the machine that has it, as they are when it runs: a person may change the folder
   * at any time. Undefined when the session has no folder, or its runtime no machines.
   */
  readonly workspace: Effect.Effect<
    Workspace.Resolved | undefined,
    Workspace.UnavailableError | MachineService.MachineError
  >;
};

/** An extension a plugin contributes, built for each session as its process starts. */
export type Definition = {
  /** Reverse-DNS id, named in the logs. */
  readonly key: string;
  /** Undefined when the extension has nothing to do for the session. The scope closes with the session's process. */
  readonly make: (context: Context) => Effect.Effect<Extension | undefined, never, Database.Service | Scope.Scope>;
};

const WITHDRAWN = 'The earlier notes with this name no longer apply. Do not follow them.';

/**
 * The notes that put `texts` of the extension `name` in the view of a turn that sees `seen`: those not said since the
 * last summary, and those said before another note of the extension that is no longer true, which would otherwise read
 * as its latest word. An extension with nothing left to say gets a note that withdraws what it said. The name is in each
 * note, as the conversation is all that outlives the session's process.
 */
export const notesNotInView = (
  name: string,
  texts: readonly string[] | undefined,
  seen: readonly Message.Message[],
): readonly string[] => {
  if (texts === undefined) {
    return [];
  }
  const opening = `<note from="${name}">\n`;
  const summary = seen.findLastIndex(({ blocks }) => blocks.some(({ _tag }) => _tag === 'summary'));
  const view = seen.slice(summary + 1).map((message) => Message.extractText(message));
  const said = view.some((text) => text.startsWith(opening));
  const current = texts.length > 0 || !said ? texts : [WITHDRAWN];
  const notes = current.map((text) => `${opening}${text}\n</note>`);
  const outdated = view.findLastIndex((text) => text.startsWith(opening) && !notes.includes(text));
  return notes.filter((note) => view.lastIndexOf(note) <= outdated);
};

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
