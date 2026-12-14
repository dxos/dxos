//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { Database, Filter, Query, Scope } from '@dxos/echo';
import { log } from '@dxos/log';
import { type Message } from '@dxos/types';
import { safeParseJson } from '@dxos/util';

import { ConversationSkill } from '#skills';
import { AgentChannels } from '#types';

/** The follow-up; the hook also recognizes it in the history, so it fires at most once per request. */
export const REMINDER =
  "Your reply was not sent: in a channel conversation your text goes nowhere. Send it with the channel's tool, " +
  'or, to stay silent on purpose, finish without writing anything.';

/**
 * Deterministic, with no model call: since the request's prompt the agent wrote text, and no
 * {@link AgentChannels.ChannelSendAnnotation channel send} reported posting in this conversation.
 */
const handler: Operation.WithHandler<typeof ConversationSkill.EnsureReplySent> = ConversationSkill.EnsureReplySent.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* () {
      const chat = yield* Agent.currentSession.pipe(Effect.orElseSucceed(() => undefined));
      const conversation = chat && AgentChannels.conversationOf(chat);
      if (!chat || !conversation) {
        return {};
      }

      // Unreadable history reads as nothing written, so no reminder.
      const request = yield* currentRequest.pipe(Effect.orElseSucceed((): Message.Message[] => []));
      const wrote = request.some((message) => message.sender.role === 'assistant' && textOf(message).length > 0);
      const reminded = request.some((message) => textOf(message, true).includes(REMINDER));
      if (!wrote || reminded) {
        return {};
      }
      // An unknown answer still reminds: the model sees its own history and can say the reply went out.
      return (yield* repliedIn(request, chat, conversation.thread)) === 'replied' ? {} : { followUp: REMINDER };
    }),
  ),
);

export default handler;

/** The messages of the request under way: everything since the last prompt someone wrote. */
export const currentRequest = TrajectoryStore.currentHistory.pipe(
  Effect.map((history) => history.slice(history.findLastIndex(isPrompt) + 1)),
);

/**
 * Whether the request replied: `replied` when a {@link AgentChannels.ChannelSendAnnotation channel send} in it posted
 * in the conversation, `unknown` when none did but looking up a call's operation failed, and `silent` otherwise.
 */
export type ReplyStatus = 'replied' | 'silent' | 'unknown';

/** Registry lookups {@link repliedIn} runs at once. */
const LOOKUP_CONCURRENCY = 4;

/** What a call's operation is, as far as {@link repliedIn} could look it up. */
type Lookup =
  | { readonly _tag: 'found'; readonly operation: Operation.Definition.Any }
  | { readonly _tag: 'none' | 'failed' };

/** The {@link ReplyStatus} of `request` in the conversation on `thread` of `chat`. */
export const repliedIn = Effect.fnUntraced(function* (
  request: readonly Message.Message[],
  chat: Agent.Session,
  thread: string | undefined,
) {
  const handlers = OperationHandlerSet.merge(...(yield* Capability.getAll(Capabilities.OperationHandler)));
  const calls = succeededCalls(request);
  // Each operation is looked up once: on EDGE nearly every call's handler is in another bundle, so most lookups ask
  // the registry, and a capped request makes dozens of calls to a few operations.
  const lookups = new Map(
    yield* Effect.forEach(
      [...new Set(calls.map(({ operationKey }) => operationKey))],
      (operationKey) => lookUp(handlers, operationKey).pipe(Effect.map((lookup) => [operationKey, lookup] as const)),
      { concurrency: LOOKUP_CONCURRENCY },
    ),
  );
  const replies = calls.map(({ operationKey, output, evaluated }): ReplyStatus => {
    const lookup = lookups.get(operationKey);
    if (lookup?._tag === 'failed') {
      return 'unknown';
    }
    if (lookup?._tag !== 'found') {
      // Neither here nor in the registry, so not a send this plugin knows of.
      return 'silent';
    }
    const field = AgentChannels.channelSendField(lookup.operation);
    // Code mode does not record where a send from an `eval` went, so any such send counts as the reply.
    return field !== undefined && (evaluated || isConversation(output?.[field], chat, thread)) ? 'replied' : 'silent';
  });
  return replies.includes('replied') ? 'replied' : replies.includes('unknown') ? 'unknown' : 'silent';
});

/** The operation `operationKey` names: this bundle's handler, else the registry's record of it. */
const lookUp = (handlers: OperationHandlerSet.OperationHandlerSet, operationKey: string) =>
  OperationHandlerSet.getHandlerByKey(handlers, operationKey).pipe(
    Effect.map((op): Option.Option<Operation.Definition.Any> => Option.some(op)),
    // On EDGE the hook runs in this plugin's own bundle, which holds none of plugin-discord's handlers; the
    // registry still describes the send, with the annotation that marks it.
    Effect.catch(() => fromRegistry(operationKey)),
    Effect.map(
      Option.match({
        onNone: (): Lookup => ({ _tag: 'none' }),
        onSome: (operation): Lookup => ({ _tag: 'found', operation }),
      }),
    ),
    // A registry that cannot be read raises a defect, not an error, so every cause leaves the call unclassified.
    Effect.catchCause((cause) =>
      Effect.sync((): Lookup => {
        log.warn('could not tell whether a call sent the reply', { operation: operationKey, cause });
        return { _tag: 'failed' };
      }),
    ),
  );

/** The operation `key` as the registry records it, for one whose handler lives in another plugin's bundle. */
const fromRegistry = (key: string) =>
  Database.query(
    Query.select(Filter.and(Filter.type(Operation.PersistentOperation), Filter.key(key))).from(Scope.registry()),
  ).first.pipe(Effect.map(Option.map(Operation.deserialize)));

/** A prompt someone wrote, which starts a request; synthetic prompts (a hook's follow-up) continue one. */
const isPrompt = (message: Message.Message): boolean => message.sender.role === 'user' && textOf(message).length > 0;

/**
 * The request's operation calls that returned a result rather than an error, with their operation and decoded output:
 * each tool call, and each operation a code-mode `eval` ran, which is recorded without its output.
 */
const succeededCalls = (
  request: readonly Message.Message[],
): { operationKey: string; output: Record<string, unknown> | undefined; evaluated: boolean }[] => {
  const blocks = request.flatMap((message) => message.blocks);
  const outputs = new Map(
    blocks.flatMap((block) =>
      block._tag === 'toolResult' && block.error === undefined
        ? [
            [
              block.toolCallId,
              typeof block.result === 'string' ? safeParseJson<Record<string, unknown>>(block.result) : undefined,
            ] as const,
          ]
        : [],
    ),
  );
  const calls = blocks.flatMap((block) =>
    block._tag === 'toolCall' && block.operationKey && outputs.has(block.toolCallId)
      ? [{ operationKey: block.operationKey, output: outputs.get(block.toolCallId), evaluated: false }]
      : [],
  );
  // A code-mode `eval` is one call that may run several operations; its result records which.
  const evaluated = blocks.flatMap((block) =>
    block._tag === 'toolResult'
      ? (block.invocations ?? []).flatMap(({ operationKey, error }) =>
          error === undefined ? [{ operationKey, output: undefined, evaluated: true }] : [],
        )
      : [],
  );
  return [...calls, ...evaluated];
};

/** Whether a send's destination is this conversation: its thread id, or an encoded reference to its chat. */
const isConversation = (destination: unknown, chat: Agent.Session, thread: string | undefined): boolean => {
  if (typeof destination === 'string') {
    return destination === thread;
  }
  const target =
    typeof destination === 'object' && destination !== null && '/' in destination ? destination['/'] : undefined;
  return typeof target === 'string' && target.endsWith(chat.id);
};

/** The message's finished text: what its author wrote, or with `synthetic` what the system wrote. */
const textOf = (message: Message.Message, synthetic = false): string[] =>
  message.blocks.flatMap((block) =>
    block._tag === 'text' &&
    !block.pending &&
    block.disposition !== 'cot' &&
    (block.disposition === 'synthetic') === synthetic &&
    block.text.trim().length > 0
      ? [block.text.trim()]
      : [],
  );
