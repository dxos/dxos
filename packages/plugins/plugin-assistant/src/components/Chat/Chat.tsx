//
// Copyright 2025 DXOS.org
//

import { Collapsible } from '@ark-ui/react/collapsible';
import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import React, { type PropsWithChildren, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { SessionConfig } from '@dxos/ai';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import { Steps, TrajectoryStore } from '@dxos/assistant';
import * as SlashCommand from '@dxos/assistant-toolkit/SlashCommand';
import { Event } from '@dxos/async';
import * as Agent from '@dxos/compute/Agent';
import { Database, Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import * as EffectEx from '@dxos/effect/EffectEx';
import { useIdentity, useMembers } from '@dxos/halo-react';
import { PublicKey, type URI } from '@dxos/keys';
import { log } from '@dxos/log';
import * as MarkdownCapabilities from '@dxos/plugin-document/MarkdownCapabilities';
import {
  type ChatThreadController,
  type ChatThreadEvent,
  type ChatView,
  type ForkMarker,
  ChatThread as NaturalChatThread,
  assistantRegistry,
} from '@dxos/react-ui-assistant';
import {
  type FeedModel,
  type MessageRange,
  type OutlineMarker,
  Outline as OutlineRail,
  isPrompt,
  useFeedModel,
} from '@dxos/react-ui-feed';
import { ActionToolbar, type ActionToolbarProps, createMenuAction } from '@dxos/react-ui-menu';
import { type TaskColumn, TaskList, TaskQuestion } from '@dxos/react-ui-task';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Toast from '@dxos/react-ui/Toast';
import * as Util from '@dxos/react-ui/Util';
import { type Actor, Message, Task } from '@dxos/types';
import { createObjectLinkResolver } from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';
import { hexToFallback, keyToFallback, markWork } from '@dxos/util';

import { type ChatSwitcher, bindMentions, useChatToolbarActions, useDebug, useSlashCommands } from '#hooks';
import { AssistantOperation, AssistantSurface } from '#types';

import {
  type ChatRequestContext,
  getBlockInfo,
  getChatModelState,
  getTurn,
  resolveRewind,
} from '../../chat-model/index.ts';
import { AssistantNamespace } from '../../namespace.ts';
import {
  ChatStatus,
  ChatActivity as NaturalChatActivity,
  ChatPrompt as NaturalChatPrompt,
  type ChatPromptProps as NaturalChatPromptProps,
} from '../ChatPrompt/index.ts';
import {
  ChatContextProvider,
  type ChatContextValue,
  ChatReportContextProvider,
  type ChatRequestTiming,
  ChatThreadContextProvider,
  useChatContext,
  useChatThreadContext,
} from './context.ts';
import { type ChatDrawer, type ChatEvent } from './events.ts';
import { LaneSurfaceWidget } from './LaneSurfaceWidget.tsx';
import { objectCardWidget } from './ObjectCardWidget.tsx';
import { SurfaceWidget } from './SurfaceWidget.tsx';
import { ToolkitWidget } from './ToolkitWidget.tsx';
import { useErrorRow } from './useErrorRow.ts';

//
// Root
//

type ChatRootProps = PropsWithChildren<
  Pick<ChatContextValue, 'chat' | 'chatModel' | 'debug' | 'readonly'> & {
    /** Fallback database when the chat is transient (not yet persisted). */
    db?: Database.Database;
    onEvent?: (event: ChatEvent) => void;
    /**
     * Runs (and is awaited) before the request fires on submit. Lets a transient chat
     * persist and flush its conversation feed so the agent can resolve it.
     */
    onSubmit?: (text: string) => Promise<void> | void;
    /** Called at submit time to capture ephemeral request context (e.g. companion selection). */
    getContext?: () => ChatRequestContext | undefined;
    /** The drawer open above the prompt on mount. */
    defaultDrawer?: ChatDrawer;
  }
>;

const ChatRoot = ({
  children,
  chat,
  chatModel,
  db: dbFallback,
  debug: debugProp,
  onEvent,
  onSubmit,
  getContext,
  defaultDrawer,
  readonly = false,
  ...props
}: ChatRootProps) => {
  const [debug, setDebug] = useState(debugProp ?? false);
  const [drawer, setDrawer] = useState<ChatDrawer | undefined>(defaultDrawer);
  // Slash commands run their operations through the same invoker the rest of the UI uses.
  const { invokePromise } = Hooks.useOperationInvoker();
  const chatModelState = getChatModelState(chatModel);
  const streaming = useAtomValue(chatModelState.streaming);
  const active = useAtomValue(chatModelState.active);
  const requestTiming = useRequestTiming({ active });
  // A slash command runs outside the chat model, so `streaming` does not cover it.
  const commandPending = useRef(false);
  // Transient chats have no database of their own; fall back to the supplied space db so
  // the message query and context controls operate before the chat is persisted.
  const db = (chat && Obj.getDatabase(chat)) || dbFallback;
  const commands = useSlashCommands({ registry: chatModel?.registry, db });
  const slashCommands = UiHooks.useDynamicRef(commands);

  // Reactive subscription — re-renders when the feed ref resolves. Direct `.target` reads are not reactive.
  const [feedSnapshot] = useObject(chat?.feed);
  const feed = Obj.getReactiveOrUndefined(feedSnapshot);

  // Event sink.
  const event = useMemo(() => new Event<ChatEvent>(), []);

  // The thread controller and visible range are produced by `Chat.Thread` and consumed by
  // `Chat.Outline`; lifted here so both sub-components share the same instance.
  const [controller, setController] = useState<ChatThreadController | null>(null);
  const [visibleRange, setVisibleRange] = useState<MessageRange | undefined>(undefined);

  // The chat model folds the feed and reconciles it with the streamed turn and the outbox.
  const { messages, delivery, queued, tail, lanes } = useAtomValue(chatModelState.thread);
  const { alarms, selfWakes, forks, steps } = useAtomValue(chatModelState.trajectory);

  const dump = useDebug({ chatModel });

  useEffect(() => {
    return event.on((ev) => {
      switch (ev.type) {
        case 'set-drawer': {
          setDrawer(ev.drawer);
          break;
        }

        case 'toggle-debug': {
          setDebug((debug) => {
            if (debug) {
              return false;
            } else {
              void dump();
              return true;
            }
          });
          break;
        }

        case 'rewind': {
          if (readonly) {
            break;
          }

          // Edit-and-resend: discard the prompt and everything after it, and put its text back in the
          // composer so it can be revised. Recorded on the feed, where the agent's next turn reads it. A stale
          // click (message already gone) resolves to nothing and is a no-op. A prompt sent from here keeps its
          // own row id, so the rewind names the message the agent consumed.
          const rewind = feed && db && resolveRewind(messages, ev.id);
          if (rewind) {
            const from = delivery.get(rewind.rewindFrom)?.turnId ?? rewind.rewindFrom;
            void EffectEx.runPromise(TrajectoryStore.rewind(feed, from).pipe(Effect.provide(Database.layer(db)))).catch(
              (err: unknown) => log.catch(err),
            );
            event.emit({ type: 'update-prompt', text: rewind.text });
          }
          break;
        }

        case 'fork': {
          // A fork opens at once, so the reader goes straight to the thread they asked for.
          if (feed && db && !readonly) {
            void EffectEx.runPromise(
              TrajectoryStore.forkThread(feed, { from: ev.id }).pipe(Effect.provide(Database.layer(db))),
            )
              .then((thread) => event.emit({ type: 'open-fork', thread }))
              .catch((err: unknown) => log.catch(err));
          }
          break;
        }

        case 'remove-prompt': {
          // Withdrawing a prompt the agent has not taken up: a `promptCancel` takes it out of the agent's queue,
          // and the outbox forgets this client's copy.
          const row = delivery.get(ev.id);
          if (!readonly && (row?.status === 'failed' || row?.status === 'delivered')) {
            if (row.entryId && db && feed) {
              void EffectEx.runPromise(
                TrajectoryStore.cancelPrompt(feed, row.entryId).pipe(Effect.provide(Database.layer(db))),
              ).catch((err: unknown) => log.catch(err));
            }
            if (row.outboxId) {
              chatModel?.removePrompt(row.outboxId);
            }
          }
          break;
        }

        case 'send-now': {
          if (!readonly && delivery.get(ev.id)?.status === 'delivered') {
            void chatModel?.sendNow(ev.id).catch((err: unknown) => {
              log.catch(err);
              event.emit({ type: 'error', error: err instanceof Error ? err : new Error(String(err)) });
            });
          }
          break;
        }
      }

      onEvent?.(ev);
    });
    // `feed`, `messages` and `delivery` are dependencies because the rewind and prompt branches read
    // them: without them the handler would keep resolving against whatever was mounted first.
  }, [event, dump, onEvent, db, feed, messages, delivery, chatModel, readonly]);

  useEffect(() => {
    return event.on((ev) => {
      if (ev.type !== 'respond' || !chat || readonly) {
        return;
      }
      const { messageId, requestId, optionId } = ev;
      // The operation reads the chat's feed, so it runs in the chat's space.
      const spaceId = Obj.getDatabase(chat)?.spaceId;
      void invokePromise(
        AssistantOperation.RespondToRequest,
        { chat, messageId, requestId, optionId },
        spaceId ? { spaceId } : undefined,
      ).then(({ data, error }) => {
        if (error) {
          event.emit({ type: 'error', error });
        } else if (data && !data.answered) {
          // Otherwise the click looks like it did nothing.
          event.emit({
            type: 'error',
            error: new Error('The assistant is no longer waiting for this answer. Ask it again to retry.'),
          });
        }
      });
    });
  }, [event, chat, invokePromise, readonly]);

  useEffect(() => {
    if (!chatModel || readonly) {
      return;
    }

    const sendPrompt = (text: string) => {
      markWork('chat.submit');
      chatModel.send(
        { message: text, context: getContext?.() },
        {
          prepare: async () => {
            await onSubmit?.(text);
            const currentDb = (chat && Obj.getDatabase(chat)) || db;
            // A model with no conversation behind it (a replay) has nothing to bind mentions to.
            if (currentDb && chatModel.context) {
              await bindMentions(chatModel.context, currentDb, text);
            }
          },
        },
      );
    };

    return event.on((ev) => {
      switch (ev.type) {
        case 'submit': {
          const text = ev.text.trim();
          if (text.length) {
            // A leading /command is a deterministic shortcut — executed directly, no model in
            // the loop; an unknown command falls through to the model as plain text.
            const resolved = SlashCommand.resolveSlashCommand(text, slashCommands.current);
            if (resolved) {
              // One command at a time: `invokePromise` does not queue, so two quick submissions
              // would interleave their operations and land their summaries out of order.
              if (commandPending.current) {
                break;
              }
              commandPending.current = true;
              // One rejection handler for the whole chain: `onSubmit` can throw synchronously and
              // `appendToFeed` can reject, and either would otherwise be lost with no error shown.
              void (async () => {
                if (!resolved.command.chatOnly) {
                  await Promise.resolve(onSubmit?.(text));
                }
                // Re-read after `onSubmit`: that is what persists a transient chat, so a chat that
                // began without a database has one only now.
                const currentDb = (chat && Obj.getDatabase(chat)) || db;
                if (!chat || !currentDb) {
                  throw new Error('Command requires a persisted chat.');
                }

                const result = await resolved.command.execute(resolved.args, {
                  db: currentDb,
                  chat,
                  invoke: invokePromise,
                  binder: chatModel.context,
                });
                if (result instanceof Error) {
                  throw result;
                }

                // The command's effect is otherwise invisible in the conversation: the prompt was
                // never sent, so nothing records that the user ran it. The feed is re-read here
                // because `onSubmit` is what persists a transient chat, creating it.
                const currentFeed = feed ?? chat.feed?.target;
                if (currentFeed && result.summary) {
                  const ran = result.prompt ? resolved.command.command : text;
                  await EffectEx.runPromise(
                    TrajectoryStore.appendExchange(currentFeed, { prompt: ran, reply: result.summary }).pipe(
                      Effect.provide(Database.layer(currentDb)),
                    ),
                  );
                }

                if (result.followUp) {
                  // Some effects run on the supervisor loop (delegation spawns post-turn), so the
                  // command wakes the conversation with a short synthetic prompt.
                  void chatModel.request({ message: result.followUp });
                }
                if (result.prompt) {
                  sendPrompt(result.prompt);
                }
              })()
                .catch((error) => {
                  event.emit({ type: 'error', error: error instanceof Error ? error : new Error(String(error)) });
                })
                .finally(() => {
                  commandPending.current = false;
                });
              break;
            }
            sendPrompt(text);
          }
          break;
        }

        case 'report': {
          const text = ev.text.trim();
          if (text.length) {
            // Same seam as a submitted prompt (persist first, queue while a turn runs), but the
            // content is synthetic — nobody typed it.
            void Promise.resolve(onSubmit?.(text)).then(() =>
              active
                ? chatModel.enqueue({ message: text, disposition: 'synthetic' })
                : chatModel.request({ message: text, disposition: 'synthetic' }),
            );
          }
          break;
        }

        case 'retry': {
          if (!streaming) {
            void chatModel.retry();
          }
          break;
        }

        case 'cancel': {
          void chatModel
            .cancel()
            .then(({ withdrawn }) => {
              // A prompt the agent took up stays in the thread, so giving it back as a draft too would
              // show it twice and invite sending it again.
              if (withdrawn && withdrawn.disposition !== 'synthetic') {
                event.emit({ type: 'update-prompt', text: withdrawn.message });
              }
            })
            .catch((err: unknown) => log.catch(err));
          break;
        }
      }
    });
  }, [event, chatModel, streaming, active, onSubmit, getContext, invokePromise, chat, db, feed, readonly]);

  // An inline surface (connector prompt, plugin prompt) reports its completed flow as a synthetic
  // turn, so the agent resumes without the report reading as something the user typed.
  const handleReport = useCallback((text: string) => event.emit({ type: 'report', text }), [event]);

  return (
    <ChatContextProvider
      debug={debug}
      event={event}
      db={db}
      chat={chat}
      chatModel={chatModel}
      readonly={readonly}
      started={messages.length > 0 || queued > 0}
      setController={setController}
      setVisibleRange={setVisibleRange}
      slashCommands={commands}
      steps={steps}
      drawer={drawer}
      setDrawer={setDrawer}
      {...props}
    >
      <ChatThreadContextProvider
        messages={messages}
        tail={tail}
        lanes={lanes}
        forks={forks}
        alarms={alarms}
        selfWakes={selfWakes}
        requestTiming={requestTiming}
        controller={controller}
        visibleRange={visibleRange}
      >
        <ChatReportContextProvider submit={handleReport}>{children}</ChatReportContextProvider>
      </ChatThreadContextProvider>
    </ChatContextProvider>
  );
};

ChatRoot.displayName = 'Chat.Root';

const useRequestTiming = ({ active }: { active: boolean }) => {
  const [requestTiming, setRequestTiming] = useState<ChatRequestTiming | null>(null);
  useEffect(() => {
    if (active) {
      setRequestTiming({ startedAt: Date.now(), endedAt: null });
    } else {
      setRequestTiming((prev) => (prev && prev.endedAt == null ? { ...prev, endedAt: Date.now() } : prev));
    }
  }, [active]);

  return requestTiming;
};

//
// Toolbar
//

const CHAT_TOOLBAR_NAME = 'Chat.Toolbar';

type ChatToolbarProps = Pick<ActionToolbarProps, 'attendableId' | 'alwaysActive' | 'customActions'> & {
  companionTo?: Obj.Unknown;
  /** Scopes the chat switcher; defaults to the companion chats of `companionTo`. */
  switcher?: ChatSwitcher;
};

const ChatToolbar = Util.composable<HTMLDivElement, ChatToolbarProps>(
  ({ attendableId, alwaysActive, customActions, companionTo, switcher, ...props }, forwardedRef) => {
    const { chat } = useChatContext(CHAT_TOOLBAR_NAME);
    const menuActions = useChatToolbarActions({ chat, companionTo, switcher });

    return (
      <ActionToolbar
        {...menuActions}
        attendableId={attendableId}
        alwaysActive={alwaysActive}
        customActions={customActions}
        {...Util.composableProps(props)}
        ref={forwardedRef}
      />
    );
  },
);

ChatToolbar.displayName = CHAT_TOOLBAR_NAME;

//
// Content
//

const CHAT_CONTENT_NAME = 'Chat.Content';

type ChatContentProps = {};

const ChatContent = Util.composable<HTMLDivElement, ChatContentProps>(({ children, ...props }, forwardedRef) => {
  return (
    <div {...Util.composableProps(props, { classNames: 'dx-expand flex flex-col' })} ref={forwardedRef}>
      {children}
    </div>
  );
});

ChatContent.displayName = CHAT_CONTENT_NAME;

//
// Markers
//

const PROMPT_SNIPPET_LINES = 3;
const PROMPT_SNIPPET_CHARS = 280;
const PROMPT_TITLE_CHARS = 100;

/**
 * The text the reader actually wrote. Synthetic blocks carry injected context and tool results, so
 * titling a marker from them would name the machinery rather than the prompt.
 */
const authoredText = (message: Message.Message): string =>
  message.blocks
    .flatMap((block) => (block._tag === 'text' && block.disposition !== 'synthetic' ? [block.text] : []))
    .join('\n');

/** First non-empty line of a message's text, truncated for the marker title. */
const promptTitle = (message: Message.Message): string => {
  const text = authoredText(message).trim();
  const firstLine = text.split('\n').find((line) => line.trim().length) ?? '';
  return firstLine.length > PROMPT_TITLE_CHARS ? `${firstLine.slice(0, PROMPT_TITLE_CHARS)}…` : firstLine;
};

/** First few text lines of an assistant reply (tool calls, reasoning and status are excluded). */
const replySnippet = (message: Message.Message): string | undefined => {
  // `extractText` keeps only `text` blocks, so tool calls / reasoning / status are dropped.
  const text = Message.extractText(message).trim();
  if (!text.length) {
    return undefined;
  }
  const snippet = text
    .split('\n')
    .filter((line) => line.trim().length)
    .slice(0, PROMPT_SNIPPET_LINES)
    .join('\n');
  return snippet.length > PROMPT_SNIPPET_CHARS ? `${snippet.slice(0, PROMPT_SNIPPET_CHARS)}…` : snippet;
};

/**
 * Build one outline marker per user-prompt turn: title = the prompt text, description = a snippet
 * of the following assistant reply, range = the turn's index span (prompt → next prompt). Message
 * indices, not document offsets: the feed navigates by index, so no range table exists any more.
 */
const buildMarkers = (messages: Message.Message[]): OutlineMarker[] => {
  const markers: OutlineMarker[] = [];
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    // Role alone would also match tool results and injected context, which travel back as
    // `user`-role messages; `isPrompt` is the feed's single definition of a stop.
    if (!isPrompt(message)) {
      continue;
    }

    // Extend the turn up to the next prompt: a tool-result turn belongs to the turn it serves, so
    // stopping on any `user`-role message would cut the range at the first tool call.
    let turnTo = index + 1;
    let description: string | undefined;
    for (let next = index + 1; next < messages.length; next++) {
      const nextMessage = messages[next];
      if (isPrompt(nextMessage)) {
        break;
      }
      turnTo = next + 1;
      if (!description && nextMessage.sender.role === 'assistant') {
        description = replySnippet(nextMessage);
      }
    }

    markers.push({
      id: message.id,
      title: promptTitle(message) || 'Prompt',
      description,
      range: { from: index, to: turnTo },
    });
  }
  return markers;
};

//
// Thread
//

const CHAT_THREAD_NAME = 'Chat.Thread';

/** The plugin's `surface`, `lane` and `toolkit` widgets layered over the package registry: they can dispatch a Surface. */
const chatRegistry = {
  surface: {
    block: true,
    Component: SurfaceWidget,
  },
  lane: {
    ...assistantRegistry.lane,
    Component: LaneSurfaceWidget,
  },
  toolkit: {
    ...assistantRegistry.toolkit,
    Component: ToolkitWidget,
  },
} as const;

type ChatThreadProps = Util.ThemedClassName<{
  viewType?: ChatView;
  /** Blank lines kept below the tail at rest — breathing room above the composer. */
  tailLines?: number;
  /** Hue of the user's messages; defaults to the identity's hue. */
  userHue?: string;
  /** Shows each block's estimated token count beside it. */
  showTokens?: boolean;
  /** Invoked from the over-quota error to open the usage dashboard. */
  onViewUsage?: () => void;
}>;

/**
 * Tells the feed model when a message changes in place: a feed query re-emits only when its set of
 * ids changes, so an edit (a permission card recording its answer) reaches its row only this way.
 */
const useInPlaceUpdates = (model: FeedModel, messages: readonly Message.Message[]) => {
  useEffect(() => {
    const unsubscribes = messages
      .filter((message) => Obj.isObject(message))
      .map((message) => Obj.subscribe(message, () => model.update(message.id)));
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [model, messages]);
};

const ChatThread = ({
  classNames,
  viewType,
  tailLines,
  userHue: userHueProp,
  showTokens,
  onViewUsage,
}: ChatThreadProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const { chat, db, debug, event, chatModel, readonly, setController, setVisibleRange } =
    useChatContext(CHAT_THREAD_NAME);
  const { messages, tail, lanes, forks } = useChatThreadContext(CHAT_THREAD_NAME);
  const getLane = useCallback((message: Message.Message) => lanes?.get(message.id), [lanes]);
  const forkMarkers = useMemo(() => {
    const markers = new Map<string, ForkMarker[]>();
    for (const fork of forks ?? []) {
      if (fork.from !== undefined) {
        markers.set(fork.from, [
          ...(markers.get(fork.from) ?? []),
          { id: fork.id, label: fork.purpose ?? t('fork.label') },
        ]);
      }
    }
    return markers;
  }, [forks, t]);
  const getForks = useCallback((message: Message.Message) => forkMarkers.get(message.id), [forkMarkers]);
  const identity = useIdentity();
  // Read-only decorations plugins contribute for rendered markdown, such as pills for their links.
  const renderExtensions = Hooks.useCapabilities(MarkdownCapabilities.RenderExtension);
  const extensions = useMemo(() => renderExtensions.flat(), [renderExtensions]);
  // Embedded objects resolve against the chat's database (the fallback one while it is transient).
  const objectImage = useMemo(() => objectCardWidget(db), [db]);
  const resolveObjectLink = useMemo(() => db && createObjectLinkResolver(db), [db]);
  // A block reference's chip reads the object's name once it is loaded — resolved through the
  // database's own ref, which honours the URI's space and the DXN forms — and the package default's
  // bare "Object" until then; the thread re-renders as the message's blocks settle.
  const getObject = useCallback(
    (uri: URI.URI): Obj.Unknown | undefined => {
      try {
        return db?.makeRef<Obj.Unknown>(uri).target;
      } catch {
        return undefined;
      }
    },
    [db],
  );
  const getObjectLabel = useCallback(
    (uri: URI.URI): string => {
      const object = getObject(uri);
      return (object && Obj.getLabel(object)) || 'Object';
    },
    [getObject],
  );
  const getObjectIcon = useCallback(
    (uri: URI.URI): string | undefined => {
      const object = getObject(uri);
      return object && Obj.getIcon(object)?.icon;
    },
    [getObject],
  );
  const [toastError, setToastError] = useState<Error | undefined>(undefined);
  const retryable = useAtomValue(getChatModelState(chatModel).retryable);
  const modelError = Option.getOrUndefined(useAtomValue(getChatModelState(chatModel).error));
  // A failed request ends the thread until it is retried or another prompt is sent. A row of the thread and not of
  // `messages`, which the outline and the streaming row index into.
  const errorRow = useErrorRow({
    error: modelError,
    retryable: retryable && !readonly,
    viewUsage: onViewUsage !== undefined,
  });
  const rows = useMemo(() => (errorRow ? [...messages, errorRow] : messages), [messages, errorRow]);

  // The model is the adapter: the projected array is folded in with `replace`, streaming chunks
  // arrive as updates on one identity, and the window is told — the old `MessageSyncer`'s cursor
  // and range table have no equivalent left.
  const model = useFeedModel(rows, { stops: 'prompt' });
  useInPlaceUpdates(model, messages);
  const streaming = useAtomValue(getChatModelState(chatModel).streaming);
  useEffect(() => {
    // The answer streams above any prompts still waiting for the agent, which end the thread.
    const last = messages[messages.length - 1 - tail];
    model.setStreaming(streaming && last?.sender.role === 'assistant' ? last.id : undefined);
  }, [model, streaming, messages, tail]);

  // Prompts carry their author's DID; members resolve it to the name and colours presence shows them with.
  const members = useMembers(db?.spaceId);
  const getAuthor = useCallback(
    (sender: Actor.Actor) => {
      const member = sender.identityDid ? members.find((member) => member.did === sender.identityDid) : undefined;
      if (!member) {
        return undefined;
      }

      const fallback = member.identityKey ? hexToFallback(member.identityKey) : undefined;
      return {
        name: member.displayName,
        hue: member.data?.hue ?? fallback?.hue,
        emoji: member.data?.emoji ?? fallback?.emoji,
      };
    },
    [members],
  );

  const userHue = useMemo(
    () =>
      userHueProp ||
      identity?.data?.hue ||
      keyToFallback(identity?.identityKey ? PublicKey.fromHex(identity.identityKey) : PublicKey.random()).hue,
    [userHueProp, identity],
  );

  const controllerRef = useRef<ChatThreadController | null>(null);
  // Share the controller with `Chat.Outline` (and keep the local ref for event handling).
  const handleControllerRef = useCallback(
    (instance: ChatThreadController | null) => {
      controllerRef.current = instance;
      setController(instance);
    },
    [setController],
  );

  useEffect(() => {
    return event.on((event) => {
      switch (event.type) {
        case 'submit':
        case 'scroll-to-bottom':
          controllerRef.current?.scrollToBottom();
          break;
        case 'nav-previous':
          controllerRef.current?.navigation.step(-1);
          break;
        case 'nav-next':
          controllerRef.current?.navigation.step(1);
          break;
        case 'error':
          setToastError(event.error);
          break;
        case 'view-usage':
          onViewUsage?.();
          break;
        default:
          log.info('no handled', event);
      }
    });
  }, [event, onViewUsage]);

  // Rewind (the prompt toolbar) and submit (suggestion/select widgets) land on the shared bus,
  // where `Chat.Root` already resolves them.
  const handleEvent = useCallback((ev: ChatThreadEvent) => event.emit(ev), [event]);

  if (!identity) {
    return <div className='dx-expand' />;
  }

  return (
    <>
      <NaturalChatThread.Root
        model={model}
        viewType={viewType}
        registry={chatRegistry}
        objectImage={objectImage}
        resolveObjectLink={resolveObjectLink}
        extensions={extensions}
        getObjectLabel={getObjectLabel}
        getObjectIcon={getObjectIcon}
        userHue={userHue}
        userDid={identity.did}
        getAuthor={getAuthor}
        getLane={getLane}
        tailLines={tailLines}
        debug={debug}
        // An external agent keeps its own context, which a rewind of the transcript cannot reach.
        rewind={!readonly && SessionConfig.harnessOf(chat?.session) === SessionConfig.COMPOSER_HARNESS}
        // Forking needs the trajectory the Composer harness writes; an external agent keeps its own.
        fork={!readonly && SessionConfig.harnessOf(chat?.session) === SessionConfig.COMPOSER_HARNESS}
        getForks={getForks}
        getBlockInfo={getBlockInfo}
        getTurn={getTurn}
        showTokens={showTokens}
        onEvent={handleEvent}
        onRangeChange={setVisibleRange}
        controllerRef={handleControllerRef}
      >
        <NaturalChatThread.Viewport classNames={classNames} />
      </NaturalChatThread.Root>

      {/* Errors of the chat's own controls (a slash command, an answered request); a failed request is a row. */}
      <Toast.Root
        data-testid='assistant.error-toast'
        open={!!toastError}
        duration={20_000}
        onOpenChange={(open) => !open && setToastError(undefined)}
      >
        <Toast.Header icon='ph--warning--regular'>{t('ai-service-error.label')}</Toast.Header>
        <Toast.Description>{toastError?.message}</Toast.Description>
      </Toast.Root>
    </>
  );
};

ChatThread.displayName = CHAT_THREAD_NAME;

//
// Outline
//

const CHAT_OUTLINE_NAME = 'Chat.Outline';

type ChatOutlineProps = Util.ThemedClassName<{}>;

/**
 * Anchor-marker rail for the thread: one tick per user-prompt turn. Reads the shared controller
 * and the visible index range from context; clicking a tick jumps the thread to that turn, on the
 * same navigation seam as the toolbar and the arrow keys.
 */
const ChatOutline = ({ classNames }: ChatOutlineProps) => {
  const { messages, visibleRange, controller } = useChatThreadContext(CHAT_OUTLINE_NAME);

  const markers = useMemo(() => buildMarkers(messages), [messages]);
  const handleSelect = useCallback(
    (marker: OutlineMarker) => {
      controller?.navigation.jumpTo(marker.range.from, 'smooth');
    },
    [controller],
  );
  const handleNavigate = useCallback((delta: number) => controller?.navigation.step(delta), [controller]);

  if (markers.length < 2) {
    return null;
  }

  return (
    <OutlineRail
      classNames={classNames}
      markers={markers}
      // `endIndex` is inclusive; the rail's `to` is exclusive.
      visibleRange={visibleRange ? { from: visibleRange.startIndex, to: visibleRange.endIndex + 1 } : undefined}
      onSelect={handleSelect}
      onNavigate={handleNavigate}
    />
  );
};

ChatOutline.displayName = CHAT_OUTLINE_NAME;

//
// Prompt
//

const CHAT_PROMPT_NAME = 'Chat.Prompt';

type ChatPromptProps = Omit<
  NaturalChatPromptProps,
  'chat' | 'db' | 'chatModel' | 'event' | 'drawers' | 'started' | 'slashCommands'
>;

/**
 * The composer with its drawers above it: the chat's tasks with the agent's steps, and what it has in context (with any
 * section a plugin contributes). One drawer is open at a time.
 */
const ChatPrompt = ({ classNames, ...props }: ChatPromptProps) => {
  const { chat, db, chatModel, event, started, slashCommands, steps, drawer, setDrawer } =
    useChatContext(CHAT_PROMPT_NAME);

  const [tasks] = useObject(chat, 'tasks');
  const available = useMemo(() => {
    const drawers: ChatDrawer[] = [];
    if (tasks != null) {
      drawers.push('tasks');
    }
    if (chat && chatModel && db) {
      drawers.push('context');
    }
    return drawers;
  }, [chat, chatModel, db, tasks]);
  const open = drawer && available.includes(drawer) ? drawer : undefined;

  // The agent's first open step brings its panel up, once: a reader who then closes it keeps it closed.
  const announcedRef = useRef(false);
  const working = steps.steps.some(Steps.isOpen);
  useEffect(() => {
    if (working && !announcedRef.current) {
      announcedRef.current = true;
      if (!drawer) {
        setDrawer('tasks');
      }
    }
  }, [working, drawer, setDrawer]);

  // Switching drawers closes the open one first, so the next slides in rather than swapping in place.
  const [visible, setVisible] = useState(open);
  const [requested, setRequested] = useState(open);
  if (open !== requested) {
    setRequested(open);
    setVisible(visible && open ? undefined : open);
  }

  // With animations off no `animationend` fires, so a switch with no close animation running completes at once.
  const drawerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!visible && open && (drawerRef.current?.getAnimations().length ?? 0) === 0) {
      setVisible(open);
    }
  }, [visible, open]);

  const shownRef = useRef(visible);
  if (visible) {
    shownRef.current = visible;
  }
  const shown = visible ?? shownRef.current ?? available[0];

  const contextOpenedRef = useRef(false);
  if (open === 'context') {
    contextOpenedRef.current = true;
  }

  return (
    <Collapsible.Root
      open={visible !== undefined}
      onOpenChange={({ open }) => !open && setDrawer(undefined)}
      lazyMount={false}
    >
      {/* The height the machine measures is what the ramp animates against, so the region clips. */}
      {available.length > 0 && (
        <Collapsible.Content
          ref={drawerRef}
          className='overflow-hidden data-[state=closed]:animate-slide-up data-[state=open]:animate-slide-down'
          onAnimationEnd={(event) => event.target === event.currentTarget && !visible && open && setVisible(open)}
        >
          {/* The same surface and border as the prompt below, so the two read as one shell. */}
          <div className='shrink-0 max-h-[40dvh] overflow-y-auto dx-group-surface border border-separator-subtle border-b-0 rounded-t-sm'>
            {available.includes('tasks') && (
              <div hidden={shown !== 'tasks'}>
                <ChatTaskList classNames='text-fg-muted' />
              </div>
            )}
            {available.includes('context') && contextOpenedRef.current && (
              <div hidden={shown !== 'context'}>
                <ChatContextDrawer />
              </div>
            )}
          </div>
        </Collapsible.Content>
      )}
      <NaturalChatPrompt
        {...props}
        classNames={[visible && 'rounded-t-none', classNames]}
        db={db}
        chat={chat}
        chatModel={chatModel}
        event={event}
        started={started}
        slashCommands={slashCommands}
        drawers={{ available, open }}
      />
    </Collapsible.Root>
  );
};

ChatPrompt.displayName = CHAT_PROMPT_NAME;

const CHAT_CONTEXT_DRAWER_NAME = 'Chat.ContextDrawer';

const ChatContextDrawer = () => {
  const { chat, db, chatModel } = useChatContext(CHAT_CONTEXT_DRAWER_NAME);
  return (
    <div className='flex flex-col gap-1 p-1' data-testid='assistant.details'>
      {chat && <Surface.Surface type={AssistantSurface.ChatDetails} data={{ chat, db, context: chatModel?.context }} />}
    </div>
  );
};

//
// TaskList
//

const CHAT_TASK_LIST_NAME = 'Chat.TaskList';

/** Rows the chat's list shows before it scrolls. */
const CHAT_TASK_ROWS = 8;

const CHAT_TASK_COLUMNS: readonly TaskColumn[] = [
  'gutter',
  'status',
  'title',
  'priority',
  'estimate',
  'time',
  'actions',
];

const FINISHED: ReadonlySet<Task.Status> = new Set<Task.Status>(['done', 'duplicate', 'cancelled', 'failed']);

/** The chat's tasks and the agent's steps, as the one hierarchy they form, with the time spent on each. */
const ChatTaskList = Util.composable<HTMLDivElement>((props, forwardedRef) => {
  const { chat, event, steps } = useChatContext(CHAT_TASK_LIST_NAME);
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);

  // Both the chat (membership) and each ref (row objects): a query re-emits only on membership.
  const [chatSnapshot] = useObject(chat);
  const taskRefs = chatSnapshot?.tasks;
  const tasks = useAtomValue(
    useMemo(() => Atom.make((get) => Task.dedupeById((taskRefs ?? []).map((ref) => get(ref.atom)))), [taskRefs]),
  );

  // Every task's status is read here, since one changed while no agent ran is not among the session's events.
  const { timings, done } = useAtomValue(
    useMemo(
      () =>
        Atom.make((get) => {
          const statuses = [...tasks.map((task) => get(Obj.atom(task))), ...steps.steps].map(({ status }) => status);
          return {
            timings: Steps.withTasks(steps, tasks).timings,
            done: statuses.filter((status) => status && FINISHED.has(status)).length,
          };
        }),
      [steps, tasks],
    ),
  );
  const total = tasks.length + steps.steps.length;

  // The same primitive the task commands use, so the parent edge and the refs cannot diverge.
  const handleCreate = useCallback(
    ({ title, ...props }: Task.Draft) => {
      const db = chat && Obj.getDatabase(chat);
      if (chat && db) {
        Effect.runSync(
          Agent.addTask(chat, title, props).pipe(Effect.provideService(Database.Service, Database.makeService(db))),
        );
      }
    },
    [chat],
  );

  // The same primitive the task commands use: it sweeps the checklist and destroys only what the
  // chat owns, so a delegated task keeps the set that parents it.
  const handleDelete = useCallback(
    (task: Task.Task) => {
      const db = chat && Obj.getDatabase(chat);
      if (chat && db) {
        Effect.runSync(
          Agent.deleteTask(chat, tasks, task).pipe(Effect.provideService(Database.Service, Database.makeService(db))),
        );
      }
    },
    [chat, tasks],
  );

  const handleUpdate = useCallback((task: Task.Task, patch: Task.Edit) => {
    Task.update(task, patch, { approve: true });
  }, []);

  // Execution is a prompt, not a direct write: the agent owns the task's lifecycle (assignment,
  // delegation, status), so the row asks for the work the way the reader would, by ordinal — the
  // number the row shows, and the one `/task:run` and the agent's selectors resolve.
  const handleExecute = useCallback(
    (task: Task.Task) => {
      const ordinal = tasks.findIndex(({ id }) => id === task.id) + 1;
      event.emit({ type: 'submit', text: t('execute-task.prompt', { ordinal }) });
    },
    [tasks, event, t],
  );

  // Contributed actions rather than fixed chrome, matching `TaskSetArticle`: two items, so the row
  // shows one overflow menu rather than a bare delete button.
  const getTaskActions = useCallback(
    (task: Task.Task) => [
      createMenuAction(`execute-${task.id}`, () => handleExecute(task), {
        label: t('execute-task.label'),
        icon: 'ph--play--regular',
        // A finished task has nothing left to implement.
        disabled: task.status === 'done' || task.status === 'cancelled',
        testId: 'tasks.task.execute',
      }),
      createMenuAction(`delete-${task.id}`, () => handleDelete(task), {
        label: t('delete-task.label'),
        icon: 'ph--trash--regular',
        testId: 'tasks.task.delete',
      }),
    ],
    [handleExecute, handleDelete, t],
  );

  if (!chat) {
    return null;
  }

  return (
    <TaskList.Root
      tasks={tasks}
      steps={steps.steps}
      timings={timings}
      hierarchical
      // The prompt frames the list, and its rows are too narrow for who holds a task or its reference.
      flush
      columns={CHAT_TASK_COLUMNS}
      showMnemonics={false}
      onTaskCreate={handleCreate}
      onTaskUpdate={handleUpdate}
      getTaskActions={getTaskActions}
    >
      {/* The inset puts the list's outer columns on the same lines as the context drawer's icons and carets. */}
      <div {...Util.composableProps(props, { classNames: 'flex flex-col dx-grow px-1' })} ref={forwardedRef}>
        {total > 0 && (
          <div className='px-2 pt-1 text-end text-xs text-description' data-testid='assistant.chat-tasks.progress'>
            {t('tasks-progress.label', { done, total })}
          </div>
        )}
        {/* Sized to its rows up to a limit; only a longer list scrolls, never showing a partial row. */}
        <TaskList.Viewport rows={CHAT_TASK_ROWS}>
          <TaskList.Content />
        </TaskList.Viewport>
        {/* What the agent is blocked on, under the list it asked about: the list itself carries no
            questions — a row replaying them grew by a line each — but a chat is where the asking
            happened, so the answer is given here rather than in a pane the reader has to open. */}
        <ChatTaskQuestions tasks={tasks} />
        {/* Only creates: a task is changed through its own row controls, not by selecting it into the strip. */}
        <TaskList.Editor createOnly />
      </div>
    </TaskList.Root>
  );
});

ChatTaskList.displayName = CHAT_TASK_LIST_NAME;

/**
 * The open questions across the chat's tasks, each with the means to answer it.
 *
 * Answers go through the operation rather than `Task.answer`, so the conversation that asked is
 * resumed — which is the whole point of answering here instead of on the task.
 */
const ChatTaskQuestions = ({ tasks }: { tasks: readonly Task.Task[] }) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const threads = useMemo(
    () =>
      tasks.flatMap((task) =>
        Task.getQuestions(task.history)
          .filter(({ answer }) => !answer)
          .map((thread) => ({ task, thread })),
      ),
    [tasks],
  );

  const handleAnswer = useCallback(
    (task: Task.Task, questionId: string, answer: string) => {
      const spaceId = Obj.getDatabase(task)?.spaceId;
      if (spaceId) {
        // The operation reports a refused write in its result, not only by rejecting, so both are checked.
        invokePromise(AssistantOperation.AnswerQuestion, { task, question: questionId, answer }, { spaceId })
          .then((result) => {
            if (result.error || !result.data?.accepted) {
              log.warn('question was not answered', { task: task.id, question: questionId, error: result.error });
            }
          })
          .catch((err) => log.catch(err));
      }
    },
    [invokePromise],
  );

  if (threads.length === 0) {
    return null;
  }

  return (
    <Layout.Flex column gap='sm' classNames='p-2' data-testid='chat.taskQuestions'>
      {threads.map(({ task, thread }) => (
        <TaskQuestion
          key={thread.question.id}
          thread={thread}
          onAnswer={(answer) => handleAnswer(task, thread.question.id, answer)}
        />
      ))}
    </Layout.Flex>
  );
};

ChatTaskQuestions.displayName = 'Chat.TaskQuestions';

//
// Activity
//

const CHAT_ACTIVITY_NAME = 'Chat.Activity';

/**
 * The activity line bound to the chat's chat model and the chat's pending alarms: what the agent is
 * doing, for as long as it is doing anything. The line itself takes resolved values, so it lives
 * beside the prompt with the rest of the presentational parts and only the binding is here.
 */
const ChatActivity = ({ classNames }: Util.ThemedClassName) => {
  const { chatModel } = useChatContext(CHAT_ACTIVITY_NAME);
  const { alarms } = useChatThreadContext(CHAT_ACTIVITY_NAME);
  const activity = useAtomValue(getChatModelState(chatModel).activity);

  // Earliest pending alarm: the agent wakes at the first one, so a later one says nothing about the
  // wait in front of the reader.
  return <NaturalChatActivity classNames={classNames} activity={activity} wakeAt={alarms[0]?.wakeAt} />;
};

ChatActivity.displayName = CHAT_ACTIVITY_NAME;

//
// Suggestions
//

const CHAT_SUGGESTIONS_NAME = 'Chat.Suggestions';

type ChatSuggestionsProps = Util.ThemedClassName<{
  /** Prompts offered as one-click chips; nothing renders when there are none. */
  suggestions: readonly string[];
  /** Called after a chip's prompt is submitted, e.g. to stop offering it. */
  onSelect?: (text: string) => void;
}>;

/**
 * A row of premade prompts above the composer. A chip submits its prompt exactly as the thread's own suggestion chips
 * do, through the chat's event bus, so slash commands and queueing behave as if it had been typed.
 */
const ChatSuggestions = ({ classNames, suggestions, onSelect }: ChatSuggestionsProps) => {
  const { event } = useChatContext(CHAT_SUGGESTIONS_NAME);
  if (suggestions.length === 0) {
    return null;
  }

  return (
    <div role='group' className={mx('flex flex-wrap gap-1', classNames)} data-testid='chat.suggestions'>
      {suggestions.map((text) => (
        <Button.Root
          key={text}
          classNames='max-w-full'
          icon='ph--lightning--regular'
          size='sm'
          data-testid='chat.suggestion'
          onClick={() => {
            event.emit({ type: 'submit', text });
            onSelect?.(text);
          }}
        >
          {/* A prompt longer than the composer would otherwise spill out of both sides of its chip. */}
          <span className='min-w-0 truncate' title={text}>
            {text}
          </span>
        </Button.Root>
      ))}
    </div>
  );
};

ChatSuggestions.displayName = CHAT_SUGGESTIONS_NAME;

//
// Chat
//

export const Chat = {
  Root: ChatRoot,
  Toolbar: ChatToolbar,
  Content: ChatContent,
  Prompt: ChatPrompt,
  Activity: ChatActivity,
  Suggestions: ChatSuggestions,
  Status: ChatStatus,
  Thread: ChatThread,
  Outline: ChatOutline,
};

export type {
  ChatContentProps,
  ChatEvent,
  ChatOutlineProps,
  ChatPromptProps,
  ChatRootProps,
  ChatSuggestionsProps,
  ChatThreadProps,
  ChatToolbarProps,
};
