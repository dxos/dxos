//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { Database, Obj, Ref, Tag } from '@dxos/echo';
import { EID, type EntityId } from '@dxos/keys';
import { TagIndex } from '@dxos/schema';

import type * as Mailbox from './Mailbox.ts';
import * as SystemTags from './SystemTags.ts';

/**
 * Topics are the columns of the mailbox's board layout: local {@link Tag}s listed, in column order, on
 * `Mailbox.topics`. A conversation sits in a topic when its messages carry the topic's tag in the
 * mailbox's tag index, so a topic is also an ordinary `#tag` the search box can filter by.
 */

/** Label used when the conversation a topic is started from has no subject. */
export const DEFAULT_LABEL = 'New topic';

/** Longest label a topic named after its first conversation gets, so a column header stays one line. */
const MAX_LABEL_LENGTH = 40;

/** Hues handed to new topics in turn, so neighbouring columns differ. */
const HUES = ['blue', 'green', 'amber', 'purple', 'cyan', 'rose', 'teal', 'indigo', 'orange', 'emerald'] as const;

/** The mailbox's topic tags in column order, skipping any whose tag has not loaded. */
export const getTags = (mailbox: Mailbox.Mailbox): Tag.Tag[] =>
  (mailbox.topics ?? []).flatMap((ref) => (ref.target ? [ref.target] : []));

/** A topic's id in the tag index: its tag's URI. */
export const getUri = (tag: Tag.Tag): string => Obj.getURI(tag).toString();

/** A label for a topic started from a conversation: its subject without reply/forward prefixes, shortened. */
export const makeLabel = (subject: string | undefined): string => {
  const text = (subject ?? '').replace(/^\s*((re|fwd?|aw|wg)\s*:\s*)+/i, '').trim();
  if (text.length === 0) {
    return DEFAULT_LABEL;
  }
  return text.length > MAX_LABEL_LENGTH ? `${text.slice(0, MAX_LABEL_LENGTH - 1).trimEnd()}…` : text;
};

/**
 * Splits items into topic columns: an item joins the topic of its newest message that carries one, so
 * a reply arriving in a sorted conversation keeps it where it was. Items with no topic are `unsorted`.
 * Each column keeps the order `items` arrive in.
 */
export const allocate = <T>(
  items: readonly T[],
  topicUris: readonly string[],
  members: ReadonlyMap<string, readonly EntityId[]>,
  getMessageIds: (item: T) => readonly string[],
): { unsorted: T[]; topics: Map<string, T[]> } => {
  const topicOf = new Map<string, string>();
  // Earlier topics win when a message somehow carries two, matching the column order.
  for (const uri of [...topicUris].reverse()) {
    for (const id of members.get(uri) ?? []) {
      topicOf.set(id, uri);
    }
  }

  const topics = new Map<string, T[]>(topicUris.map((uri) => [uri, []]));
  const unsorted: T[] = [];
  for (const item of items) {
    const uri = getMessageIds(item)
      .map((id) => topicOf.get(id))
      .find((uri) => uri !== undefined);
    const column = uri !== undefined ? topics.get(uri) : undefined;
    if (column) {
      column.push(item);
    } else {
      unsorted.push(item);
    }
  }

  return { unsorted, topics };
};

/** The entity id a tag id names, so absolute and space-relative URIs compare alike. */
const tagEntityId = (tagId: string): string => {
  const eid = EID.tryParse(tagId);
  return (eid && EID.getEntityId(eid)) || tagId;
};

/**
 * Moves messages into a topic (or out of every topic when `topicUri` is undefined): a message sits in
 * at most one topic, so its other topic tags come off.
 */
export const assign = Effect.fn('Topics.assign')(function* (
  mailbox: Mailbox.Mailbox,
  messageIds: readonly EntityId[],
  topicUri: string | undefined,
) {
  const accessor = TagIndex.bind(yield* SystemTags.ensureTagIndex(mailbox));
  const target = topicUri && tagEntityId(topicUri);
  // From the stored refs, not their targets: a topic whose tag has not loaded must still come off.
  const topicIds = new Set((mailbox.topics ?? []).map((ref) => tagEntityId(ref.uri)));
  for (const messageId of messageIds) {
    // The stored keys themselves, since `unsetTag` matches a key exactly.
    for (const key of accessor.tags(messageId)) {
      const id = tagEntityId(key);
      if (topicIds.has(id) && id !== target) {
        accessor.unsetTag(key, messageId);
      }
    }
  }

  // A topic removed while the move was pending must not regain its messages; they stay unsorted, as `remove` leaves them.
  if (topicUri && target && topicIds.has(target)) {
    accessor.setBatch(messageIds.map((objectId) => ({ tagId: topicUri, objectId })));
  }
});

/**
 * Appends a topic column named `label`, reusing a local tag of that label (as typing `#label` would),
 * and returns its tag.
 */
export const create = Effect.fn('Topics.create')(function* (mailbox: Mailbox.Mailbox, label: string) {
  const { db } = yield* Database.Service;
  const hue = HUES[(mailbox.topics?.length ?? 0) % HUES.length];
  const tag = yield* Effect.promise(() => Tag.findOrCreate(db, { label, hue }));
  if (!(mailbox.topics ?? []).some((ref) => tagEntityId(ref.uri) === tag.id)) {
    Obj.update(mailbox, (mailbox) => {
      if (mailbox.topics === undefined) {
        mailbox.topics = [];
      }
      // Pushed in place: an assigned array is a new list, so concurrent appends would overwrite each other.
      mailbox.topics.push(Ref.make(tag));
    });
  }
  return tag;
});

/**
 * Removes a topic column; its conversations go back to unsorted. The tag itself stays, since other
 * objects in the space may carry it.
 */
export const remove = Effect.fn('Topics.remove')(function* (mailbox: Mailbox.Mailbox, topicUri: string) {
  const accessor = TagIndex.bind(yield* SystemTags.ensureTagIndex(mailbox));
  for (const messageId of [...accessor.objects(topicUri)]) {
    for (const key of accessor.tags(messageId)) {
      if (tagEntityId(key) === tagEntityId(topicUri)) {
        accessor.unsetTag(key, messageId);
      }
    }
  }

  const id = tagEntityId(topicUri);
  Obj.update(mailbox, (mailbox) => {
    const at = mailbox.topics?.findIndex((ref) => tagEntityId(ref.uri) === id) ?? -1;
    if (at !== -1) {
      mailbox.topics?.splice(at, 1);
    }
  });
});

/**
 * Moves a topic column to `index` among the columns the board shows, which are the topics whose tags
 * have loaded: it lands right after the shown topic before it, wherever unloaded refs sit between them.
 */
export const move = (mailbox: Mailbox.Mailbox, topicUri: string, index: number): void => {
  const id = tagEntityId(topicUri);
  Obj.update(mailbox, (mailbox) => {
    const topics = mailbox.topics;
    const from = topics?.findIndex((ref) => tagEntityId(ref.uri) === id) ?? -1;
    const tag = from === -1 ? undefined : topics?.[from]?.target;
    if (!topics || !tag) {
      return;
    }
    // Raw positions of the shown topics once the moved one is out of the list.
    const shown = topics.flatMap((ref, raw) => (raw !== from && ref.target ? [raw < from ? raw : raw - 1] : []));
    const at = Math.min(Math.max(index, 0), shown.length);
    const to = at === 0 ? (shown[0] ?? 0) : shown[at - 1] + 1;
    if (to !== from) {
      // A fresh ref: a ref spliced out of an ECHO array is a stored value, which the schema rejects on reinsert.
      topics.splice(from, 1);
      topics.splice(to, 0, Ref.make(tag));
    }
  });
};
