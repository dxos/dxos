//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';

import { Database, Filter, Obj, Ref, Tag } from '@dxos/echo';
import { type EntityId } from '@dxos/keys';
import { Tagging, TagIndex } from '@dxos/schema';

/**
 * Canonical, provider-agnostic system tags. Each provider maps its own vocabulary onto these (Gmail
 * labels, JMAP mailbox roles + keywords), so a Gmail star, a JMAP `$flagged` keyword, and a
 * locally-toggled star resolve to the *same* {@link Tag} object (likewise inbox/sent/etc.). Custom user
 * labels/folders keep their own provider-scoped tags (`findOrCreateGmailTag`/`findOrCreateJmapTag`).
 *
 * `draft` is the one entry with no provider mapping: applied/removed locally at compose/send time
 * (`DraftEmailAndOpen`, `useSendEmail`), never synced from a provider's own draft signal.
 *
 * The source is space-general (`Tag.CANONICAL_ORIGIN`), not mail-specific, so the same tag identities
 * apply to any object in the space — and `Tag.isProviderTag` reads it to keep these locally toggleable
 * while foreign provider tags stay read-only (see `Tag.md` §"Tag origin").
 *
 * TODO(wittjosiah): Factor the registry below out — the *origin* now lives in `@dxos/echo`, but the
 *   entries themselves are still mail-flavoured and belong in a shared tag package.
 */
export const SYSTEM_TAG_SOURCE = Tag.CANONICAL_ORIGIN;

/** The canonical system-tag registry. Each entry's `id` is the stable foreign-key slug. */
export const SystemTag = {
  starred: {
    id: 'starred',
    label: 'Starred',
    hue: 'amber',
  },
  inbox: {
    id: 'inbox',
    label: 'Inbox',
    hue: 'blue',
  },
  // Mapped from Gmail's `UNREAD` both ways, and removed locally when a message is opened.
  unread: {
    id: 'unread',
    label: 'Unread',
    hue: 'sky',
  },
  important: {
    id: 'important',
    label: 'Important',
    hue: 'orange',
  },
  sent: {
    id: 'sent',
    label: 'Sent',
    hue: 'green',
  },
  draft: {
    id: 'draft',
    label: 'Draft',
    hue: 'yellow',
  },
  personal: {
    id: 'personal',
    label: 'Personal',
    hue: 'neutral',
  },
  social: {
    id: 'social',
    label: 'Social',
    hue: 'cyan',
  },
  promotions: {
    id: 'promotions',
    label: 'Promotions',
    hue: 'emerald',
  },
  updates: {
    id: 'updates',
    label: 'Updates',
    hue: 'indigo',
  },
  forums: {
    id: 'forums',
    label: 'Forums',
    hue: 'purple',
  },
  // Applied locally by the classification pipeline (`ClassifyMailbox`), and mappable from a
  // provider's spam/junk folder by a future sync mapper.
  spam: {
    id: 'spam',
    label: 'Spam',
    hue: 'red',
  },
  // Priority bands, applied locally by triage (`TriageMailbox`); a message carries at most one. The
  // mailbox list groups by them, so the vocabulary lives with the other system tags.
  priorityUrgent: {
    id: 'priority-urgent',
    label: 'Urgent',
    hue: 'red',
  },
  priorityHigh: {
    id: 'priority-high',
    label: 'High priority',
    hue: 'orange',
  },
  priorityNormal: {
    id: 'priority-normal',
    label: 'Normal',
    hue: 'blue',
  },
  priorityLow: {
    id: 'priority-low',
    label: 'Low priority',
    hue: 'neutral',
  },
} as const;
export type SystemTagId = keyof typeof SystemTag;

/** Priority bands, most pressing first; the order the mailbox list groups messages in. */
export const PRIORITY_TAGS = ['priorityUrgent', 'priorityHigh', 'priorityNormal', 'priorityLow'] as const;
export type PriorityTagId = (typeof PRIORITY_TAGS)[number];

/** The stable foreign key identifying a canonical system {@link Tag}. */
export const systemTagKey = (id: SystemTagId) => ({ source: SYSTEM_TAG_SOURCE, id });

/**
 * Finds-or-creates the canonical system {@link Tag}, keyed by {@link systemTagKey}. Uses the DXOS
 * label/hue (never the provider's), so a provider re-sync never renames or recolours a system tag.
 */
export const findOrCreateSystemTag = (db: Pick<Database.Database, 'query' | 'add'>, id: SystemTagId) =>
  Tag.findOrCreate(db, { key: systemTagKey(id), label: SystemTag[id].label, hue: SystemTag[id].hue });

//
// Generic tag-membership helpers over a container's TagIndex (e.g. a Mailbox's Messages, a Calendar's
// Events). Each is generic over *any* tag uri, so callers pass a {@link SystemTagId} (via
// {@link findOrCreateSystemTag}) or a user tag's uri interchangeably.
//

/**
 * Object that owns a child {@link TagIndex} for tagging its immutable feed members. The `tags` ref is
 * optional to tolerate containers created before the field existed (provisioned lazily by
 * {@link toggleTag}).
 */
export type TagContainer = { tags?: Ref.Ref<TagIndex.TagIndex> };

/** Member ids carrying the given tag (pass the resolved tag uri). */
export const getTaggedIds = (container: TagContainer, tagUri: string | undefined): ReadonlySet<string> =>
  tagUri && container.tags?.target ? new Set(TagIndex.bind(container.tags.target).objects(tagUri)) : new Set<string>();

const NOT_TAGGED = Atom.make(() => false);

/** Per-member tag-membership boolean atom family over a container's TagIndex. */
export type TaggedFamily = (memberId: EntityId) => Atom.Atom<boolean>;

/**
 * Per-member tag-membership atom family. Each atom yields whether one object carries the given tag and
 * re-renders only when that membership changes.
 */
export const tagAtom = (tagIndex: TagIndex.TagIndex | undefined, tagUri: string | undefined): TaggedFamily => {
  if (!tagIndex || !tagUri) {
    return () => NOT_TAGGED;
  }
  return (memberId: EntityId) => TagIndex.atom(tagIndex, memberId, tagUri);
};

/**
 * The container's tag index, provisioned on first use: containers created before the `tags` field
 * existed have none, and no tagging path should be the one that fails on it. An index that exists but
 * is not loaded yet is loaded, never replaced, since a fresh one would orphan every membership it holds.
 */
export const ensureTagIndex = Effect.fn('SystemTags.ensureTagIndex')(function* (container: Obj.Any & TagContainer) {
  if (container.tags) {
    return yield* Database.load(container.tags);
  }
  const { db } = yield* Database.Service;
  const index = db.add(Obj.make(TagIndex.TagIndex, { index: {}, [Obj.Parent]: container }));
  Obj.update(container, (container) => {
    container.tags = Ref.make(index);
  });
  return index;
});

// By the index's canonical match, as a seeded space stores its tag keys space-relative and live code absolute.
const carries = (index: TagIndex.TagIndex, object: Obj.Any | Obj.Snapshot<Obj.Any>, uri: string): boolean =>
  TagIndex.bind(index).objects(uri).includes(object.id);

/**
 * Toggles a canonical system tag on a member object, provisioning the container's tag index on first
 * use. Depends on `Database.Service` for `db` — run within a layer that provides it, or
 * `.pipe(Effect.provide(Database.layer(db)))` from a plain `Database.Database`.
 */
export const toggleTag = Effect.fn('SystemTags.toggleTag')(function* (
  container: Obj.Any & TagContainer,
  // Member is tagged via the container's index (keyed by id), so an immutable snapshot works too.
  object: Obj.Any | Obj.Snapshot<Obj.Any>,
  tagId: SystemTagId,
) {
  const { db } = yield* Database.Service;
  const index = yield* ensureTagIndex(container);
  const tag = yield* Effect.promise(() => findOrCreateSystemTag(db, tagId));
  const uri = Obj.getURI(tag).toString();
  if (carries(index, object, uri)) {
    Tagging.unset(object, uri, { index });
  } else {
    Tagging.set(object, uri, { index });
  }
});

/**
 * Applies a system tag to many objects at once, idempotently.
 *
 * Distinct from {@link toggleTag}: toggling a batch would UNTAG whichever members already carried
 * the tag, so a second run would undo the first. Bulk labelling has to be a set, not a flip.
 */
export const applyTagToAll = Effect.fn('SystemTags.applyTagToAll')(function* (
  container: Obj.Any & TagContainer,
  objects: readonly (Obj.Any | Obj.Snapshot<Obj.Any>)[],
  tagId: SystemTagId,
) {
  if (objects.length === 0) {
    return 0;
  }

  const { db } = yield* Database.Service;
  const index = yield* ensureTagIndex(container);
  const tag = yield* Effect.promise(() => findOrCreateSystemTag(db, tagId));
  const uri = Obj.getURI(tag).toString();
  let applied = 0;
  for (const object of objects) {
    if (!carries(index, object, uri)) {
      Tagging.set(object, uri, { index });
      applied++;
    }
  }

  return applied;
});

/**
 * Removes a system tag from members that carry it, idempotently. Unlike {@link toggleTag} it never
 * creates the tag or the container's index: with neither there is nothing to remove.
 */
export const removeTag = Effect.fn('SystemTags.removeTag')(function* (
  container: Obj.Any & TagContainer,
  objects: readonly (Obj.Any | Obj.Snapshot<Obj.Any>)[],
  tagId: SystemTagId,
) {
  if (objects.length === 0 || !container.tags) {
    return 0;
  }

  const { db } = yield* Database.Service;
  const [tag] = yield* Effect.promise(() => db.query(Filter.foreignKeys(Tag.Tag, [systemTagKey(tagId)])).run());
  if (!tag) {
    return 0;
  }

  const index = yield* ensureTagIndex(container);
  const uri = Obj.getURI(tag).toString();
  let removed = 0;
  for (const object of objects) {
    if (carries(index, object, uri)) {
      Tagging.unset(object, uri, { index });
      removed++;
    }
  }

  return removed;
});
