//
// Copyright 2024 DXOS.org
//

import React, { type MouseEvent as ReactMouseEvent, useCallback, useMemo } from 'react';

import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as PendingReply from '@dxos/app-toolkit/PendingReply';
import { Obj, Relation } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import {
  type Mention,
  Message as MessageComponent,
  type MessageMetadata,
  Thread,
  type ThreadComponents,
  ThreadStatusProps,
} from '@dxos/react-ui-thread';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import { type AnchoredTo, Message, Thread as ThreadType } from '@dxos/types';
import { type ObjectLinkResolver, mention } from '@dxos/ui-editor';
import { hoverableControlItem } from '@dxos/ui-theme';

import { useThreadMessages } from '#hooks';

import { ReviewNamespace } from '../../namespace.ts';

// TODO(wittjosiah): Factor out to @dxos/echo-react as a reactive hook that subscribes to
// relation changes. The try/catch should not be necessary — Relation.getSource should
// return undefined rather than throw when the source is transiently unavailable.
const useRelationSource = <T extends Relation.Unknown>(relation: T): Relation.SourceOf<T> | undefined => {
  try {
    return Relation.getSource(relation);
  } catch {
    return undefined;
  }
};

export type CommentThreadProps = Pick<ThreadStatusProps, 'activity'> & {
  anchor: AnchoredTo.AnchoredTo;
  /** The anchor names a field its object no longer holds, so the thread reads as detached. */
  orphaned?: boolean;
  /** Messages to show in place of the thread's feed, for a host with no database (a story). */
  messages?: Message.Message[];
  /** Injected renderers (e.g. the Surface-backed object tile) supplied by the container. */
  components: ThreadComponents;
  /** The local author's metadata for the reply composer. */
  authorMetadata: MessageMetadata;
  /** The local identity DID (decides message editability). */
  identityDid?: string;
  /**
   * Actors the composer completes after `@` (space members and the comments agent), with the hue of each one's avatar
   * that their mention pills take.
   */
  mentions?: Mention[];
  /** Loads what a link to an object shows; when given, such links render as chips. */
  resolveLink?: ObjectLinkResolver;
  current?: boolean;
  /** Nothing may be written, so an agent's reply that is overdue is left as it is, and cannot be stopped. */
  readOnly?: boolean;
  /** Resolve a message author's presentational metadata; supplied by the container (space-aware). */
  getMetadata: (message: Message.Message) => MessageMetadata;
  onAttend?: (anchor: AnchoredTo.AnchoredTo) => void;
  /**
   * Called when the thread is deliberately activated (clicked). Distinct from `onAttend` (passive
   * focus): only a click asks the anchored content to reveal and highlight this thread.
   */
  onActivate?: (anchor: AnchoredTo.AnchoredTo) => void;
  onComment?: (anchor: AnchoredTo.AnchoredTo, message: string) => void;
  onResolve?: (anchor: AnchoredTo.AnchoredTo) => void;
  onMessageDelete?: (anchor: AnchoredTo.AnchoredTo, message: Message.Message) => void;
  onThreadDelete?: (anchor: AnchoredTo.AnchoredTo) => void;
  onAcceptProposal?: (anchor: AnchoredTo.AnchoredTo, message: Message.Message) => void;
  /** Apply the change this (branch-review) thread is anchored to and resolve it; shown while diffing. */
  onAcceptChange?: (anchor: AnchoredTo.AnchoredTo) => void;
  /** Apply the change a message suggests in place, and resolve the thread. */
  onApplyChange?: (anchor: AnchoredTo.AnchoredTo, message: Message.Message) => void;
  /** Dismiss the change a message suggests, leaving the text as it is. */
  onDismissChange?: (anchor: AnchoredTo.AnchoredTo, message: Message.Message) => void;
};

/**
 * A single anchored comment thread, rendered on the `@dxos/react-ui-thread`
 * primitives (`Thread.*` / `Message.Tile`).
 */
export const CommentThread = ({
  activity,
  anchor,
  orphaned,
  messages,
  components,
  authorMetadata,
  identityDid,
  mentions,
  resolveLink,
  current,
  readOnly,
  getMetadata,
  onAttend,
  onActivate,
  onComment,
  onResolve,
  onMessageDelete,
  onThreadDelete,
  onAcceptProposal,
  onAcceptChange,
  onApplyChange,
  onDismissChange,
}: CommentThreadProps) => {
  const { t } = Hooks.useTranslation(ReviewNamespace.key);
  const source = useRelationSource(anchor);
  const thread = source && Obj.instanceOf(ThreadType.Thread, source) ? source : undefined;
  // A thread with no anchor is on the whole object and quotes nothing, unless it had quoted text that is now gone.
  const wholeObject = !anchor.anchor && !thread?.name;
  const detached = (!anchor.anchor && !wholeObject) || !!orphaned;
  const threadUri = thread ? Obj.getURI(thread) : undefined;
  const [status] = useObject(thread, 'status');
  const feedMessages = useThreadMessages(thread);
  const mentionExtension = useMemo(
    () => (mentions?.length ? mention({ names: mentions.map(({ name }) => name) }) : undefined),
    [mentions],
  );
  const loadedMessages = messages ?? feedMessages;
  ToolkitHooks.useSettleOverdue(feedMessages, !readOnly);

  const handleAttend = useCallback(() => onAttend?.(anchor), [onAttend, anchor]);
  const handleActivate = useCallback(() => onActivate?.(anchor), [onActivate, anchor]);
  // Activating reveals the thread in the anchored document, moving focus to that plank. Operating the
  // thread's own controls is not that gesture: it would pull focus out of the editor a control just
  // opened, mid-keystroke.
  const handleContentClickCapture = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (event.target instanceof Element && event.target.closest('button')) {
        return;
      }
      handleActivate();
    },
    [handleActivate],
  );
  const handleResolve = useCallback(() => onResolve?.(anchor), [onResolve, anchor]);
  const handleMessageUpdate = useCallback(
    (messageId: string, text: string) => {
      const message = loadedMessages.find(({ id }) => id === messageId);
      if (message) {
        Message.setText(message, text);
      }
    },
    [loadedMessages],
  );
  const handleMessageDelete = useCallback(
    (messageId: string) => {
      // `Thread.Root` (react-ui-thread) hands back the bare entity id it renders each tile under.
      const message = loadedMessages.find(({ id }) => id === messageId);
      if (message) {
        onMessageDelete?.(anchor, message);
      }
    },
    [onMessageDelete, anchor, loadedMessages],
  );
  const handleMessageStop = useCallback(
    (messageId: string) => {
      const message = loadedMessages.find(({ id }) => id === messageId);
      if (message) {
        PendingReply.stop(message);
      }
    },
    [loadedMessages],
  );
  const handleThreadDelete = useCallback(() => onThreadDelete?.(anchor), [onThreadDelete, anchor]);
  const handleAcceptChange = useCallback(() => onAcceptChange?.(anchor), [onAcceptChange, anchor]);
  const handleAcceptProposal = useCallback(
    (messageId: string) => {
      const message = loadedMessages.find(({ id }) => id === messageId);
      if (message) {
        onAcceptProposal?.(anchor, message);
      }
    },
    [onAcceptProposal, anchor, loadedMessages],
  );
  const handleApplyChange = useCallback(
    (messageId: string) => {
      const message = loadedMessages.find(({ id }) => id === messageId);
      if (message) {
        onApplyChange?.(anchor, message);
      }
    },
    [onApplyChange, anchor, loadedMessages],
  );
  const handleDismissChange = useCallback(
    (messageId: string) => {
      const message = loadedMessages.find(({ id }) => id === messageId);
      if (message) {
        onDismissChange?.(anchor, message);
      }
    },
    [onDismissChange, anchor, loadedMessages],
  );
  // A resolved or detached suggestion has nothing left to apply.
  const suggesting = !detached && status !== 'resolved';

  const handleComment = useCallback(
    (text: string): boolean => {
      // Reject (don't clear the composer) when there's no text or no handler.
      if (!onComment || !text) {
        return false;
      }
      onComment(anchor, text);
      return true;
    },
    [anchor, onComment],
  );

  if (!thread || !threadUri) {
    return null;
  }

  const headerControls = (
    <Layout.Flex align='center' classNames='pe-2'>
      {status === 'staged' && <Tag.Tag hue='neutral'>{t('draft.button')}</Tag.Tag>}
      {onAcceptChange && !detached && status !== 'resolved' && (
        <Button.Root
          data-testid='thread.accept-change'
          variant='ghost'
          icon='ph--check-circle--regular'
          iconOnly
          label={t('accept-change.label')}
          classNames={['p-1! mx-0! transition-opacity', hoverableControlItem]}
          onClick={handleAcceptChange}
        />
      )}
      {onResolve && !(status === 'staged') && (
        <Button.Root
          data-testid='thread.resolve'
          variant='ghost'
          icon={status === 'resolved' ? 'ph--check--fill' : 'ph--check--regular'}
          iconOnly
          label={t('resolve-thread.label')}
          classNames={['p-1! mx-0! transition-opacity', status !== 'resolved' && hoverableControlItem]}
          onClick={handleResolve}
        />
      )}
      {onThreadDelete && (
        <Button.Root
          data-testid='thread.delete'
          variant='ghost'
          icon='ph--x--regular'
          iconOnly
          label={t('delete-thread.label')}
          classNames={['p-1! mx-0! transition-opacity', hoverableControlItem]}
          onClick={handleThreadDelete}
        />
      )}
    </Layout.Flex>
  );

  const header = detached ? (
    <Tooltip.Trigger asChild content={t('detached-thread.label')} side='top'>
      <Thread.Header
        detached
        current={current}
        title={thread.name}
        timestamp={loadedMessages[0]?.created}
        onSelect={handleActivate}
        controls={headerControls}
      />
    </Tooltip.Trigger>
  ) : (
    <Thread.Header
      current={current}
      title={thread.name}
      timestamp={wholeObject ? undefined : loadedMessages[0]?.created}
      onSelect={handleActivate}
      controls={headerControls}
    />
  );

  return (
    <Thread.Root
      components={components}
      identityDid={identityDid}
      getMetadata={getMetadata}
      mentions={mentions}
      resolveLink={resolveLink}
      onMessageUpdate={handleMessageUpdate}
      onMessageDelete={onMessageDelete ? handleMessageDelete : undefined}
      onMessageStop={readOnly ? undefined : handleMessageStop}
      onAcceptProposal={onAcceptProposal ? handleAcceptProposal : undefined}
      onAcceptChange={onApplyChange && suggesting ? handleApplyChange : undefined}
      onRejectChange={onDismissChange && suggesting ? handleDismissChange : undefined}
    >
      <Thread.Content
        id={threadUri}
        classNames='pt-2 border-b border-separator-subtle last:border-none'
        current={current}
        onClickCapture={handleContentClickCapture}
        onFocusCapture={handleAttend}
      >
        {header}

        {/*
          Comment threads have few messages and live inside the companion's outer
          scroll area, so render tiles inline (not the virtual stack) — this keeps
          them at full width.
        */}
        {/*
          Keyed by the object id, not the URI (see `CommentState`): a URI's spelling changes as the
          thread persists, remounting the tile and destroying an editor holding in-progress text.
        */}
        {loadedMessages.map((message, index) => (
          <MessageComponent.Tile
            key={message.id}
            message={message}
            // The thread's own buttons are right above the first message.
            controlsPosition={index === 0 ? 'inside' : 'above'}
          />
        ))}

        {/*
          Autofocus only newly-created (draft) threads. Once the first message is
          posted the thread transitions from 'staged' → 'active' and stops stealing
          focus, so multiple active threads no longer fight for focus.
        */}
        <Thread.Textbox
          {...authorMetadata}
          placeholder={t('message.placeholder')}
          autoFocus={status === 'staged'}
          extensions={mentionExtension}
          onSend={handleComment}
        />

        <Thread.Status activity={activity}>{t('activity.message')}</Thread.Status>
      </Thread.Content>
    </Thread.Root>
  );
};
