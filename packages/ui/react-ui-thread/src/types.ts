//
// Copyright 2024 DXOS.org
//

import { type ComponentType } from 'react';

import { type Obj } from '@dxos/echo';
import { type Message } from '@dxos/types';
import { type NamedObject, type ObjectLinkResolver } from '@dxos/ui-editor';
import { type FallbackValue } from '@dxos/util';

/**
 * Presentational metadata for a message author, resolved by the host (e.g. from
 * space members / identity) and supplied to the UI layer — keeps this package
 * free of `@dxos/react-client`.
 */
export type MessageMetadata = {
  id?: string;
  timestamp?: string;
  authorId?: string;
  authorName?: string;
  authorImgSrc?: string;
  authorAvatarProps?: FallbackValue;
};

/**
 * Renders an object/reference message block. Injected by the host plugin
 * (typically backed by an app-framework `Surface`) so this package stays free
 * of `@dxos/app-framework`.
 */
export type ObjectTileComponent = ComponentType<{ subject: Obj.Unknown }>;

export type ThreadComponents = {
  Object?: ObjectTileComponent;
};

/** Callbacks raised by message tiles, handled by the host. */
export type MessageCallbacks = {
  /** Save the text of a message its author edited in the composer; offered to its author only (omit to hide the affordance). */
  onMessageUpdate?: (messageId: string, text: string) => void;
  /**
   * Send `text` as a reply to a message, returning `true` to accept it as a new message is accepted; offered on every
   * message (omit to hide the affordance).
   */
  onMessageReply?: (messageId: string, text: string) => boolean;
  /**
   * Put an emoji on a message, or take the reader's own off it (`active` false); offered on every message (omit to hide
   * the affordance, which leaves the reactions to be read).
   */
  onMessageReact?: (messageId: string, emoji: string, active: boolean) => void;
  /** Delete a message by id; offered to its author only (omit to hide the affordance). */
  onMessageDelete?: (messageId: string) => void;
  /** Give up on a reply that is still being written; offered to everyone on a pending message (omit to hide the affordance). */
  onMessageStop?: (messageId: string) => void;
  /** Accept an assistant proposal block on a message (omit to hide the affordance). */
  onAcceptProposal?: (messageId: string) => void;
  /** Accept a suggested-change block on a message (omit to hide the affordance). */
  onAcceptChange?: (messageId: string) => void;
  /** Reject a suggested-change block on a message (omit to hide the affordance). */
  onRejectChange?: (messageId: string) => void;
  /** Select a message — the host reveals what it refers to (omit to leave tiles inert). */
  onMessageSelect?: (messageId: string) => void;
};

/** Shared context provided by `Thread.Root` to its message tiles. */
/** An actor that can be `@`-mentioned: the name completed after `@`, and their avatar's hue. */
export type Mention = { name: string; hue?: string };

export type ThreadContextValue = {
  /** The selected message, accented in the list. */
  currentMessageId?: string;
  /** Resolve presentational metadata for a message. */
  getMetadata: (message: Message.Message) => MessageMetadata;
  /** Injected renderers (e.g. object/reference tiles). */
  components: ThreadComponents;
  /** DID of the local identity; its own messages are the ones it may edit and delete. */
  identityDid?: string;
  /** Actors an `@name` can refer to: a mention of one renders as a single pill in their avatar's hue. */
  mentions?: readonly Mention[];
  /** Only the listed `mentions` render as pills, so a pill means the name reached somebody. */
  strictMentions?: boolean;
  /** Loads what an object link shows; when given, links to objects render as chips. */
  resolveLink?: ObjectLinkResolver;
  /** Objects that messages name; each of those names in a message's text renders as a link to its object. */
  namedObjects?: readonly NamedObject[];
} & MessageCallbacks;
