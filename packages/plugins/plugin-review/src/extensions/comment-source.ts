//
// Copyright 2024 DXOS.org
//

import type * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';

import { Filter, Obj, Query, Relation } from '@dxos/echo';
import { getTextInRange } from '@dxos/echo-client';
import { type Doc } from '@dxos/echo-doc';
import { OperationInvoker } from '@dxos/operation';
import { AnchoredTo, Thread } from '@dxos/types';

import { CommentOperation, ReviewCapabilities } from '#types';

/** The string an editor binds, and how the threads of its subject anchor into it. */
export type CommentTarget = {
  /** The object the threads anchor to. */
  subject: Obj.Unknown;
  /** The string the editor is bound to; anchor quotes resolve against it. */
  accessor?: Doc.Accessor;
  /**
   * The string's place in the subject. Anchors into it are path anchors (`AnchoredTo.formatPathAnchor`); without a
   * path they are the editor's own `from:to` cursor ranges, as in a Markdown document's content.
   */
  path?: readonly AnchoredTo.PathSegment[];
};

export type CommentSyncStore = {
  registry: Registry.AtomRegistry;
  stateAtom: Atom.Writable<ReviewCapabilities.CommentState>;
};

export type CommentSyncOptions = {
  // The active review branch (the core branch the editor is showing); undefined = main. Threaded from
  // the markdown editor (which resolves it from the per-object version selection) rather than read
  // from core `getCurrentBranch`, which stays 'main' under this branch's per-surface binding model.
  reviewBranch?: string;
  // The active branch is a per-user suggestion branch: inline comment creation is prohibited.
  suggestionBranch?: boolean;
  // Whether comment marks/creation render at all (per the review policy); `false` hides comments
  // entirely (e.g. a distraction-free reading mode). Defaults to shown.
  showComments?: boolean;
};

/**
 * The ECHO side of an editor's comments, which the CodeMirror and Wordgard comment extensions share: the anchors of
 * the subject's open threads as `from:to` cursor ranges, and the handlers that create, move, delete and select them.
 */
export type CommentSource = {
  /** The URI of the object the threads anchor to. */
  objectId: string;
  /** The active review branch new comments are tagged with; undefined = main. */
  reviewBranch?: string;
  /** Inline comment creation is prohibited (a suggestion branch); existing comments still render. */
  readonly: boolean;
  /**
   * The editor's comment id is the thread's OBJECT id, never its URI: a URI's spelling changes as a draft persists
   * (see `CommentState`), which breaks every id comparison downstream.
   */
  getComments: () => { id: string; cursor: string }[];
  subscribe: (sink: () => void) => () => void;
  /** Renames each thread after the text its anchor now covers; editors call it when their text changes. */
  updateNames: () => void;
  onCreate: (props: { cursor: string; branch?: string }) => void;
  onDelete: (props: { id: string }) => void;
  onUpdate: (props: { id: string; cursor: string }) => void;
  onSelect: (selection: { current?: string; closest?: string }) => void;
  onActivate: (current: string) => void;
};

/**
 * Drafts a deletion removed, by thread id, for undo to bring back. A draft is not persisted, and the source that
 * removed one can be replaced (comments hidden and shown again) before the undo, so they are kept per store.
 */
const removedDraftsByStore = new WeakMap<CommentSyncStore['stateAtom'], Map<string, AnchoredTo.AnchoredTo>>();

/** The comment source for the string an editor binds; undefined when comments are unavailable or hidden. */
export const createCommentSource = (
  store: CommentSyncStore,
  target?: CommentTarget,
  invokePromise?: OperationInvoker.OperationInvoker['invokePromise'],
  options: CommentSyncOptions = {},
): CommentSource | undefined => {
  const { reviewBranch, suggestionBranch, showComments = true } = options;
  const doc = target?.subject;
  const db = doc && Obj.getDatabase(doc);
  // Nothing to show when comments are unavailable or the policy hides them.
  if (!target || !doc || !db || !invokePromise || !showComments) {
    return undefined;
  }

  const { accessor, path } = target;
  const prefix = path && AnchoredTo.formatPath(path);
  // The editor's cursor range (`from:to`) for an anchor into this string; undefined for an anchor elsewhere.
  const toCursor = (anchor: string | undefined): string | undefined => {
    const parsed = anchor ? AnchoredTo.parsePathAnchor(anchor) : undefined;
    if (prefix === undefined) {
      return parsed ? undefined : anchor;
    }
    return parsed && AnchoredTo.formatPath(parsed.path) === prefix ? `${parsed.from}:${parsed.to}` : undefined;
  };
  const toAnchor = (cursor: string): string => {
    if (!path) {
      return cursor;
    }
    const [from, to] = cursor.split(':');
    return AnchoredTo.formatPathAnchor({ path, from, to });
  };
  // A stale or foreign cursor (a branch-doc cursor resolved against main) throws, so it reads as no quote.
  const getName = (cursor: string): string | undefined => {
    const [start, end] = cursor.split(':');
    try {
      // A rich text holds one U+FFFC marker per block, which a thread's name reads as a space.
      return accessor && getTextInRange(accessor, start, end)?.replaceAll('\uFFFC', ' ');
    } catch {
      return undefined;
    }
  };

  const { registry, stateAtom } = store;
  const objectId = Obj.getURI(doc);
  let removedDrafts = removedDraftsByStore.get(stateAtom);
  if (!removedDrafts) {
    removedDrafts = new Map();
    removedDraftsByStore.set(stateAtom, removedDrafts);
  }
  const restoreDraft = (draft: AnchoredTo.AnchoredTo): void => {
    const current = registry.get(stateAtom);
    registry.set(stateAtom, {
      ...current,
      drafts: { ...current.drafts, [objectId]: [...(current.drafts[objectId] ?? []), draft] },
    });
  };
  const query = db.query(Query.select(Filter.id(doc.id)).targetOf(AnchoredTo.AnchoredTo));
  // A replicated anchor can arrive before its thread; `getAnchors` skips it until the thread resolves, and the
  // anchor query does not notify again when it does, so a thread arrival that resolves one re-reads the anchors.
  const threads = db.query(Filter.type(Thread.Thread));

  // TODO(burdon): Externalize ECHO?
  // Get current anchors by combining query results with store drafts, scoped to the review branch so
  // inline marks show only the comments for the branch currently in view (undefined tag = main).
  const getAnchors = () =>
    query.results
      .filter((anchor) => {
        // `Relation.getSource` throws while ECHO is still resolving the source proxy (e.g. a
        // just-persisted comment relation, or during restore); skip such anchors until they resolve
        // rather than crash the query listener.
        // TODO(burdon): Mitigation — the query surfaces relations whose source isn't yet resolved.
        //   Fix at the source: have the query defer/await source resolution (or expose a resolved
        //   flag) so callers don't guard each `getSource`; then remove this try/catch.
        try {
          // Deletion is filtered on the THREAD, not the anchor: `CommentOperation.Delete` batches
          // both removals into one notification, so this subscriber can run while `query.results`
          // still holds the removed anchor, and nothing notifies again to clear its inline mark.
          const thread = Relation.getSource(anchor);
          return Obj.instanceOf(Thread.Thread, thread) && !Obj.isDeleted(thread) && thread.status !== 'resolved';
        } catch {
          return false;
        }
      })
      .concat(registry.get(stateAtom).drafts[objectId] ?? [])
      .filter((anchor) => (anchor.branch ?? 'main') === (reviewBranch ?? 'main'))
      // Dedupe by source thread, committed first: persisting a draft creates a new relation while its
      // draft entry is still listed, so for a frame both name one thread and it decorates twice.
      .filter(
        (anchor, index, all) =>
          all.findIndex((candidate) => Relation.getSource(candidate).id === Relation.getSource(anchor).id) === index,
      );

  return {
    objectId,
    reviewBranch,
    readonly: suggestionBranch ?? false,
    updateNames: () => {
      getAnchors().forEach((anchor) => {
        const cursor = toCursor(anchor.anchor);
        if (cursor) {
          // Only update if the name has changed, otherwise this will cause an infinite loop.
          // Skip if the name is empty; this means comment text was deleted, but thread name should remain.
          const name = getName(cursor);
          const thread = Relation.getSource(anchor) as Thread.Thread;
          if (name && name !== thread.name) {
            Obj.update(thread, (thread) => {
              thread.name = name;
            });
          }
        }
      });
    },
    getComments: () =>
      getAnchors().flatMap((anchor) => {
        const cursor = toCursor(anchor.anchor);
        return cursor ? [{ id: Relation.getSource(anchor).id, cursor }] : [];
      }),
    subscribe: (sink) => {
      // Subscribe to both query changes and store state changes. `comments()` primes the initial read
      // itself (after this returns), so no manual first `sink()` is needed here.
      // The query reports which anchors exist, not edits to one, so each anchor is watched too: an anchor
      // moved outside the editor (re-pointed after an agent's edit) must redraw.
      let unsubAnchors: (() => void)[] = [];
      const watchAnchors = () => {
        unsubAnchors.forEach((unsubscribe) => unsubscribe());
        unsubAnchors = query.results.map((anchor) => Relation.subscribe(anchor, sink));
      };
      const unsubQuery = query.subscribe(() => {
        watchAnchors();
        sink();
      });
      // After subscribing: a query exposes `results` only while it has a subscriber.
      watchAnchors();
      // Only when a thread's arrival changes which anchors resolve: every other thread change (each message the
      // agent posts) re-reading the comments resets the editor's comment state mid-conversation.
      let resolved = getAnchors().length;
      const unsubThreads = threads.subscribe(() => {
        const count = getAnchors().length;
        if (count !== resolved) {
          resolved = count;
          sink();
        }
      });
      // Only the subject's drafts are read from the store; other writes (the focused editor) leave the marks alone.
      let drafts = registry.get(stateAtom).drafts[objectId];
      const unsubStore = registry.subscribe(stateAtom, (state) => {
        if (state.drafts[objectId] !== drafts) {
          drafts = state.drafts[objectId];
          sink();
        }
      });
      return () => {
        unsubAnchors.forEach((unsubscribe) => unsubscribe());
        unsubQuery();
        unsubThreads();
        unsubStore();
      };
    },
    onCreate: ({ cursor, branch }) => {
      const name = getName(cursor);
      void invokePromise(CommentOperation.Create, {
        anchor: toAnchor(cursor),
        name,
        subject: doc,
        branch,
      });
    },
    onDelete: ({ id }) => {
      const drafts = registry.get(stateAtom).drafts[objectId];
      if (drafts) {
        // `id` is the source thread's object id (see getComments), so drafts match by source too.
        const index = drafts.findIndex((draft) => Relation.getSource(draft).id === id);
        if (index !== -1) {
          removedDrafts.set(id, drafts[index]);
          const current = registry.get(stateAtom);
          registry.set(stateAtom, {
            ...current,
            drafts: {
              ...current.drafts,
              [objectId]: current.drafts[objectId]?.filter((_, draftIndex) => draftIndex !== index),
            },
          });
        }
      }

      const thread = query.results.find((object) => Relation.getSource(object).id === id);
      if (thread) {
        Relation.update(thread, (thread) => {
          thread.anchor = undefined;
        });
      }
    },
    onUpdate: ({ id, cursor }) => {
      const listed = registry.get(stateAtom).drafts[objectId]?.find((d) => Relation.getSource(d).id === id);
      const removed = removedDrafts.get(id);
      removedDrafts.delete(id);
      const draft = listed ?? removed;
      if (draft) {
        const thread = Relation.getSource(draft) as Thread.Thread;
        Obj.update(thread, (thread) => {
          thread.name = getName(cursor);
        });
        Relation.update(draft, (draft) => {
          draft.anchor = toAnchor(cursor);
        });
        // Listed only once it carries the restored cursor, since listing it notifies the editor.
        if (!listed) {
          restoreDraft(draft);
        }
      }

      const relation = query.results.find((object) => Relation.getSource(object).id === id);
      if (relation) {
        const thread = Relation.getSource(relation);
        if (Obj.instanceOf(Thread.Thread, thread)) {
          Obj.update(thread, (thread) => {
            thread.name = getName(cursor);
          });
          Relation.update(relation, (relation) => {
            relation.anchor = toAnchor(cursor);
          });
        }
      }
    },
    onSelect: (selection) => {
      const current = selection.current ?? selection.closest;
      if (current) {
        void invokePromise(CommentOperation.Select, { current });
      }
    },
    // A deliberate click reveals the thread in the comments companion; `reveal` routes the companion
    // open through the Select handler (a nested operation that opens reliably).
    onActivate: (current) => {
      void invokePromise(CommentOperation.Select, { current, reveal: true });
    },
  };
};
