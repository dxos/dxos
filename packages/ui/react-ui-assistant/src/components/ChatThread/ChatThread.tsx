//
// Copyright 2026 DXOS.org
//

import { EditorView } from '@codemirror/view';
import React, {
  type ComponentPropsWithoutRef,
  type PropsWithChildren,
  type Ref,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { type FeedModel, MessageList, type MessageListController, type MessageRange } from '@dxos/react-ui-feed';
import * as Hooks from '@dxos/react-ui/Hooks';
import { type Actor, type Message } from '@dxos/types';
import {
  type Extension,
  type ObjectLinkProps,
  type ObjectLinkResolver,
  type WidgetDef,
  type XmlWidgetRegistry,
} from '@dxos/ui-editor';

import { assistantRegistry, readOnlyAssistantRegistry } from '../../registry.tsx';
import { type CreateRendererOptions, createRenderer, estimateRow, estimateVerboseRow } from '../../renderer.ts';
import { translationKey } from '../../translations.ts';
import {
  type ChatThreadEvent,
  type ChatView,
  ERROR_TAG,
  type ForkMarker,
  type GetTurn,
  type ThreadLane,
} from '../../types.ts';
import { toPlainTags, toThreadRegistry, widgetTag } from '../../widget-tag.ts';
import { type MessageAuthor, MessageChrome, MessageChromeProvider, hasOtherAuthors } from '../MessageChrome/index.ts';

//
// Context
//

const CHAT_THREAD_NAME = 'ChatThread';

type ChatThreadContextValue = {
  userHue?: string;
  viewType?: ChatView;
  onEvent?: (event: ChatThreadEvent) => void;
};

const [ChatThreadProvider, useChatThreadContext] = Hooks.createContext<ChatThreadContextValue>(CHAT_THREAD_NAME);

//
// Controller
//

/**
 * The imperative handle a host drives the thread through — the successor of the old
 * `MarkdownStreamController`, and simply the feed's own controller: everything else (visible
 * range, spans, widget state) is either context or the model's business.
 */
export type ChatThreadController = MessageListController;

//
// Root
//

type ChatThreadRootProps = PropsWithChildren<
  CreateRendererOptions & {
    /** The thread's model. `useFeedModel(messages, { stops: 'prompt' })` adapts an array host. */
    model: FeedModel;
    viewType?: ChatView;
    /** Extends {@link assistantRegistry}; the host's entries win (e.g. a real `surface` widget). */
    registry?: XmlWidgetRegistry;
    /** The block widget for an object embedded as a card (`![label](echo://…)`); the host's, since only it can render one. */
    objectImage?: WidgetDef<ObjectLinkProps>;
    /** Loads a linked object (`[label](echo://…)`) so its chip leads with the object's icon. */
    resolveObjectLink?: ObjectLinkResolver;
    /** Extensions every text block mounts with, e.g. link decorations a plugin contributes; keep the identity stable. */
    extensions?: Extension;
    /** The reader's identity hue, published to the DOM for the prompt frame's tokens. */
    userHue?: string;
    /** The reader's DID; prompts from anyone else turn on author avatars for the whole thread. */
    userDid?: string;
    /** Resolves a prompt's sender to the profile its avatar shows. */
    getAuthor?: (sender: Actor.Actor) => MessageAuthor | undefined;
    /** The lane each message belongs to, in a chat that ran several requests at once (light threads). */
    getLane?: (message: Message.Message) => ThreadLane | undefined;
    /** The recorded turn of each row, which the verbose view separates turns by; without it a prompt starts each. */
    getTurn?: GetTurn;
    /** The forks that start at each message; their markers open them. */
    getForks?: (message: Message.Message) => readonly ForkMarker[] | undefined;
    /** Blank lines kept below the tail at rest — breathing room above the host's composer. */
    tailLines?: number;
    debug?: boolean;
    /** Offers rewind under each prompt; off for an agent that cannot forget a turn. */
    rewind?: boolean;
    /** Offers forking the conversation at each answer. */
    fork?: boolean;
    /** Shows each block's estimated token count in a gutter beside it. */
    showTokens?: boolean;
    onEvent?: (event: ChatThreadEvent) => void;
    /** The visible index range, as the reader scrolls — what an outline rail tracks. */
    onRangeChange?: (range: MessageRange) => void;
    controllerRef?: Ref<ChatThreadController>;
  }
>;

/**
 * Headless root: the feed's `MessageList.Root` configured as an assistant thread — the view-typed
 * renderer, the widget registry, the prompt/answer chrome, and the chat behaviours (follow the
 * streaming tail; reserve room to bring the last prompt to the top). Composes with the feed's own
 * parts: `MessageList.Nav`, `useMessageList`, and the rails all work inside it.
 */
/** Debug's registry: identity-stable, since the feed caches its extensions per registry. */
const DEBUG_REGISTRY: XmlWidgetRegistry = { [ERROR_TAG]: assistantRegistry[ERROR_TAG] };
const READ_ONLY_DEBUG_REGISTRY: XmlWidgetRegistry = { [ERROR_TAG]: readOnlyAssistantRegistry[ERROR_TAG] };

/** A copied selection is the document's source, with its tags. */
const PLAIN_COPY = EditorView.clipboardOutputFilter.of(toPlainTags);

const ChatThreadRoot = ({
  children,
  model,
  viewType,
  registry,
  objectImage,
  resolveObjectLink,
  extensions,
  getObjectLabel,
  getObjectIcon,
  getBlockInfo,
  getTurn,
  userHue,
  userDid,
  getAuthor,
  getLane,
  getForks,
  tailLines,
  debug,
  rewind = true,
  fork = false,
  showTokens = false,
  onEvent,
  onRangeChange,
  controllerRef,
}: ChatThreadRootProps) => {
  const renderer = useMemo(
    () =>
      createRenderer(viewType, {
        getObjectLabel,
        getObjectIcon,
        showTokens,
        getBlockInfo,
        toTag: viewType === 'debug' ? undefined : widgetTag,
      }),
    [viewType, getObjectLabel, getObjectIcon, showTokens, getBlockInfo],
  );
  const verbose = useMemo(
    () =>
      viewType === 'verbose'
        ? {
            model,
            renderer,
            getBlockInfo,
            getTurn,
          }
        : undefined,
    [viewType, model, getBlockInfo, getTurn, renderer],
  );
  // Debug shows the raw document, so its tags stay visible as text; only the error row, which the host adds, has a
  // widget there.
  const readOnly = !onEvent;
  const merged = useMemo(
    () =>
      viewType === 'debug'
        ? readOnly
          ? READ_ONLY_DEBUG_REGISTRY
          : DEBUG_REGISTRY
        : toThreadRegistry({ ...(readOnly ? readOnlyAssistantRegistry : assistantRegistry), ...registry }),
    [registry, viewType, readOnly],
  );
  const threadExtensions = useMemo(() => (extensions ? [PLAIN_COPY, extensions] : PLAIN_COPY), [extensions]);
  const handleRewind = useCallback((id: string) => onEvent?.({ type: 'rewind', id }), [onEvent]);
  const handleFork = useCallback((id: string) => onEvent?.({ type: 'fork', id }), [onEvent]);
  const handleOpenFork = useCallback((thread: string) => onEvent?.({ type: 'open-fork', thread }), [onEvent]);

  // While an answer streams, the chrome keeps its toolbars hidden — a control on a half-written
  // answer invites acting on it, and the hover reveal moving with the growing rows reads as noise.
  const [streaming, setStreaming] = useState(!!model.streamingId);
  useEffect(() => {
    setStreaming(!!model.streamingId);
    return model.subscribe(() => setStreaming(!!model.streamingId));
  }, [model]);

  const [showAuthors, setShowAuthors] = useState(() => hasOtherAuthors(model.messages, userDid));
  useEffect(() => {
    setShowAuthors(hasOtherAuthors(model.messages, userDid));
    return model.subscribe(() => setShowAuthors(hasOtherAuthors(model.messages, userDid)));
  }, [model, userDid]);

  return (
    <ChatThreadProvider userHue={userHue} viewType={viewType} onEvent={onEvent}>
      <MessageChromeProvider
        onRewind={onEvent && rewind ? handleRewind : undefined}
        onFork={onEvent && fork ? handleFork : undefined}
        readOnly={readOnly}
        getForks={getForks}
        onOpenFork={handleOpenFork}
        streaming={streaming}
        showContext={viewType !== 'summary'}
        debug={debug}
        userHue={userHue}
        userDid={userDid}
        showAuthors={showAuthors}
        getAuthor={getAuthor}
        getLane={getLane}
        showTokens={showTokens && viewType !== 'debug' && viewType !== 'verbose'}
        verbose={verbose}
      >
        <MessageList.Root
          model={model}
          renderer={renderer}
          registry={merged}
          objectImage={objectImage}
          resolveObjectLink={resolveObjectLink}
          extensions={threadExtensions}
          Chrome={MessageChrome}
          estimateSize={viewType === 'verbose' ? estimateVerboseRow : estimateRow}
          debug={debug}
          stickyBottom
          tailLines={tailLines}
          onRangeChange={onRangeChange}
          controllerRef={controllerRef}
        >
          {children}
        </MessageList.Root>
      </MessageChromeProvider>
    </ChatThreadProvider>
  );
};

ChatThreadRoot.displayName = 'ChatThread.Root';

//
// Viewport
//

const CHAT_THREAD_VIEWPORT_NAME = 'ChatThread.Viewport';

type ChatThreadViewportProps = ComponentPropsWithoutRef<typeof MessageList.Viewport>;

/**
 * The scrolling thread. Suggestion and select widgets are DOM widgets carrying
 * `data-action="submit"` buttons; one delegated listener here turns those clicks into `submit`
 * events, which is what keeps the widgets renderable from the tag alone.
 */
const ChatThreadViewport = ({ children, classNames, overlay, ...props }: ChatThreadViewportProps) => {
  const { userHue, viewType, onEvent } = useChatThreadContext(CHAT_THREAD_VIEWPORT_NAME);

  const handleClick = useCallback(
    (event: React.MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const action = target.closest<HTMLElement>('[data-action]');
      const value = action?.getAttribute('data-value');
      const threadEvent = value ? toThreadEvent(action?.getAttribute('data-action'), value) : undefined;
      if (threadEvent) {
        event.preventDefault();
        event.stopPropagation();
        onEvent?.(threadEvent);
        return;
      }

      const response = target.closest<HTMLElement>('[data-action="respond"]');
      const messageId = response?.getAttribute('data-message');
      const requestId = response?.getAttribute('data-request');
      const optionId = response?.getAttribute('data-option');
      if (messageId && requestId && optionId) {
        event.preventDefault();
        event.stopPropagation();
        onEvent?.({ type: 'respond', messageId, requestId, optionId });
      }
    },
    [onEvent],
  );

  return (
    <div className='contents' data-testid='assistant.thread' data-hue={userHue} onClickCapture={handleClick}>
      {/* Every chat host is a flex column with a composer below: the scroll-container pair is the
          default, and a caller's classNames extend or override it. */}
      <MessageList.Viewport
        {...props}
        classNames={[
          'dx-grow',
          // Debug's raw tags and toolkit JSON are reference text, set smaller than the prose around them.
          viewType === 'debug' && '[&_.cm-codeblock-line]:text-sm [&_.cm-xml-tag]:text-sm',
          classNames,
        ]}
        overlay={
          <>
            <ScrollToBottom />
            {overlay}
          </>
        }
      >
        {children}
      </MessageList.Viewport>
    </div>
  );
};

ChatThreadViewport.displayName = CHAT_THREAD_VIEWPORT_NAME;

/** A widget's `data-action` button as the event it stands for; the value is the text or the message id. */
const toThreadEvent = (action: string | null | undefined, value: string): ChatThreadEvent | undefined => {
  switch (action) {
    case 'submit':
      return { type: 'submit', text: value };
    case 'remove':
      return { type: 'remove-prompt', id: value };
    case 'send-now':
      return { type: 'send-now', id: value };
    case 'retry':
    case 'view-usage':
      return { type: action };
    default:
      return undefined;
  }
};

//
// ScrollToBottom
//

const CHAT_THREAD_SCROLL_TO_BOTTOM_NAME = 'ChatThread.ScrollToBottom';

/** The feed's own control, with the assistant's label. */
const ScrollToBottom = () => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    <MessageList.ScrollToBottom label={t('scroll-to-bottom.label')} data-testid='assistant.thread.scroll-to-bottom' />
  );
};

ScrollToBottom.displayName = CHAT_THREAD_SCROLL_TO_BOTTOM_NAME;

//
// ChatThread
//

export const ChatThread = {
  Root: ChatThreadRoot,
  Viewport: ChatThreadViewport,
  ScrollToBottom,
};

export type { ChatThreadRootProps, ChatThreadViewportProps };
