//
// Copyright 2026 DXOS.org
//

import type * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';

import type { OpaqueToolkit } from '@dxos/ai';
import type * as Agent from '@dxos/compute/Agent';
import type * as Instructions from '@dxos/compute/Instructions';
import type * as Skill from '@dxos/compute/Skill';
import type { Database, Feed } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import type { Message } from '@dxos/types';

import { type AiRequest } from '../request/index.ts';
import { AiSession } from '../session/index.ts';

/**
 * Produces one turn of a conversation.
 *
 * The agent process owns everything around a turn — the input queue, alarms, tool-call redelivery,
 * delegation, skill hooks, tracing, hydration — and none of that is specific to how the turn is
 * generated. This is the one thing that is, so an alternative engine (e.g. a Claude Agent SDK host)
 * can be substituted without touching the process.
 *
 * A producer MUST append each message it produces to the conversation's feed as it goes: the chat
 * thread renders from a reactive query over that feed, so a turn that is only returned never
 * appears.
 */
export interface TurnProducer {
  /**
   * Runs a turn, appending messages to the feed and returning what it produced.
   *
   * Must be interruptible — the process wraps the call and cancels it on interrupt.
   */
  runTurn(params: TurnRequest): Effect.Effect<Message.Message[], AiRequest.RunError, AiRequest.RunRequirements>;

  /** Skills bound to this conversation, which the process fires end-request hooks against. */
  getSkills(): Skill.Skill[];
}

export type TurnRequest = {
  prompt: Parameters<AiSession.Session['createRequest']>[0]['prompt'];
  /** Who the queued prompt is from; carried onto the turn's user message. */
  sender?: Parameters<AiSession.Session['createRequest']>[0]['sender'];
  system?: string;
  mcpServers?: Parameters<AiSession.Session['createRequest']>[0]['mcpServers'];
  /** The queued message or alarm the turn answers, which it consumes rather than copies. */
  source?: AiSession.TurnSource;
  /** Model the turn runs on. */
  model?: Parameters<AiSession.Session['createRequest']>[0]['model'];
  /** The light thread the turn runs in; absent for main. A producer that ignores it runs the turn on main. */
  thread?: Parameters<AiSession.Session['createRequest']>[0]['thread'];
  /** Whether the turn may delegate to subagents in background threads. A producer that ignores it cannot. */
  delegation?: boolean;
  /**
   * Takes up the prompts queued while the turn runs, at its next step boundary (after tool results, before the next
   * model call). A producer that ignores it leaves them to the next turn.
   */
  steer?: Parameters<AiSession.Session['createRequest']>[0]['steer'];
  /** Tools the harness's extensions give the turn, beside the producer's own. A producer that ignores it has none. */
  toolkit?: OpaqueToolkit.OpaqueToolkit;
  /** Refuses the calls the turn's mode does not allow. A producer that ignores it enforces no mode. */
  toolGate?: Parameters<AiSession.Session['createRequest']>[0]['toolGate'];
  /** What the extensions place in the conversation as the turn begins and after a compaction. */
  notes?: Parameters<AiSession.Session['createRequest']>[0]['notes'];
};

export type MakeTurnProducerOptions = {
  /** The conversation the process serves; its session config says which engine runs it and how. */
  chat: Agent.Session;
  feed: Feed.Feed;
  runtime: Context.Context<Database.Service>;
  instructions: Instructions.Instructions[];
  /** Skills the host gives every conversation (see `AiContext.BinderOptions.defaultSkills`). */
  defaultSkills?: AiSession.Options['defaultSkills'];
};

/**
 * Builds the producer for a conversation as a scoped effect — teardown registers with the scope
 * (`Effect.acquireRelease`/`addFinalizer`), so the process's scope owns the producer's lifetime.
 * The default drives DXOS's own `AiSession`.
 */
export type MakeTurnProducer = (options: MakeTurnProducerOptions) => Effect.Effect<TurnProducer, never, Scope.Scope>;

/**
 * The default producer: `AiSession.Session`, which resolves the model, binds skills and context
 * objects as tools, and appends each message to the feed via its `onOutput` hook.
 */
export const makeAiSessionTurnProducer: MakeTurnProducer = ({ feed, runtime, instructions, defaultSkills }) =>
  EffectEx.acquireReleaseResource(() => new AiSession.Session({ feed, runtime, instructions, defaultSkills })).pipe(
    Effect.map((session) => ({
      runTurn: (params: TurnRequest) => session.createRequest(params),
      getSkills: () => session.context.getSkills(),
    })),
  );
