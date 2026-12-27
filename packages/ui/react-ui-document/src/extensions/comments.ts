//
// Copyright 2026 DXOS.org
//

import { Decoration, KeyBinding, Wordgard } from 'wordgard/editor';
import { history } from 'wordgard/history';
import { GardState, Transaction } from 'wordgard/state';

import { debounce } from '@dxos/async';
import { type Doc } from '@dxos/echo-doc';

import { fromCursorRange, toCursorRange } from '../model/index.ts';

const SCROLL_OPTIONS = { y: 'start', yMargin: 96 } as const;

/** A comment's anchor: the thread's id and its `from:to` Automerge cursor range. */
export type CommentAnchor = { id: string; cursor: string };

/** A comment resolved to editor positions. */
export type CommentRange = { id: string; from: number; to: number };

export type CommentsOptions = {
  /** The Automerge text the editor is bound to; anchors are cursors into it. */
  accessor: Doc.Accessor;
  /** Existing comments still render, but none can be made. */
  readonly?: boolean;
  /** The current anchors. */
  getComments: () => readonly CommentAnchor[];
  /** Calls `sink` whenever the anchors change; returns the unsubscribe. */
  subscribe: (sink: () => void) => () => void;
  /** The selection was turned into a new comment. */
  onCreate?: (props: { cursor: string }) => void;
  /** A comment's text was deleted, collapsing its range. */
  onDelete?: (props: { id: string }) => void;
  /** A deleted comment's text was restored by undo, so its anchor is stored again. */
  onUpdate?: (props: { id: string; cursor: string }) => void;
  /** The text changed, locally or from a peer. */
  onChange?: () => void;
  /** The caret moved into a comment (`current`), or the nearest one changed (`closest`). */
  onSelect?: (props: { current?: string; closest?: string }) => void;
  /** A comment was clicked. */
  onActivate?: (id: string) => void;
};

/** `collapsed` lists the comments whose text an edit deleted, since the comments were last set. */
type CommentsState = { comments: readonly CommentRange[]; current?: string; collapsed: readonly string[] };

const setComments = Transaction.Effect.define<readonly CommentRange[]>();
const setCurrent = Transaction.Effect.define<string | undefined>();

/** Text typed at a comment's start stays outside it and text typed at its end joins it, as its stored cursors resolve. */
const mapRange = (comment: CommentRange, changes: Transaction['changes']): CommentRange => {
  const from = changes.mapPos(comment.from, 1);
  return { ...comment, from, to: Math.max(from, changes.mapPos(comment.to, 1)) };
};

const restoreComment = Transaction.Effect.define<CommentRange>({
  map: (comment, changes) => {
    const range = mapRange(comment, changes);
    return range.from < range.to ? range : undefined;
  },
});

/** The handlers that turn the selection into a comment, for the toolbar's command. */
const commentCreator = GardState.Facet.define<(editor: Wordgard) => boolean>();

const commentsField = GardState.Field.define<CommentsState>({
  name: 'comments',
  create: () => ({ comments: [], collapsed: [] }),
  update: (state, tr) => {
    let next = state;
    if (tr.docChanged) {
      const comments = state.comments.map((comment) => mapRange(comment, tr.changes));
      // A peer's edit is applied as one reconciled replacement that can span words it left alone, so only a local
      // edit is evidence that a comment's text was deleted.
      const collapsed = tr.annotation(Transaction.remote)
        ? []
        : comments
            .filter(
              (comment, index) => comment.from === comment.to && state.comments[index].from < state.comments[index].to,
            )
            .map(({ id }) => id);
      next = { ...state, comments, collapsed: [...state.collapsed, ...collapsed] };
    }
    for (const effect of tr.effects) {
      if (effect.is(setComments)) {
        next = { ...next, comments: effect.value, collapsed: [] };
      } else if (effect.is(setCurrent)) {
        next = { ...next, current: effect.value };
      } else if (effect.is(restoreComment)) {
        const restored = effect.value;
        next = {
          ...next,
          comments: [...next.comments.filter((comment) => comment.id !== restored.id), restored],
          collapsed: next.collapsed.filter((id) => id !== restored.id),
        };
      }
    }
    return next;
  },
});

/** The comments the editor shows, in editor positions. */
export const getCommentRanges = (state: GardState): readonly CommentRange[] =>
  state.field(commentsField, false)?.comments ?? [];

/** Whether the selection overlaps a comment, as a toolbar enabling a comment action asks. */
export const selectionOverlapsComment = (state: GardState): boolean => {
  const { from, to } = state.selection;
  return getCommentRanges(state).some((comment) => comment.from < to && from < comment.to);
};

/** Marks a comment current, selects its start and scrolls it into view; false when the editor does not show it. */
export const revealComment = (editor: Wordgard, id: string, { focus = true }: { focus?: boolean } = {}): boolean => {
  const comment = getCommentRanges(editor.state).find((candidate) => candidate.id === id);
  if (!comment) {
    return false;
  }
  editor.dispatch({
    effects: [setCurrent.of(id), Wordgard.scrollIntoView(comment.from, SCROLL_OPTIONS)],
    // A selection the user made is kept, so it can still become a comment.
    ...(focus && editor.state.selection.empty ? { selection: { anchor: comment.from } } : {}),
  });
  if (focus) {
    editor.focus();
  }
  return true;
};

/**
 * Reveals a `from:to` cursor range (a proposed change, a search hit): with focus the caret goes to its start, else its
 * start scrolls to the top, as a followed peer's view does. False when the range cannot be resolved.
 */
export const revealAnchor = (
  editor: Wordgard,
  accessor: Doc.Accessor,
  anchor: string,
  { focus = true }: { focus?: boolean } = {},
): boolean => {
  // A change proposed at a single offset anchors as a zero-width range, which resolves only if both ends map.
  const [from] = anchor.split(':');
  const range =
    fromCursorRange(accessor, editor.state.doc, anchor) ??
    fromCursorRange(accessor, editor.state.doc, `${from}:${from}`);
  if (!range) {
    return false;
  }
  editor.dispatch({
    ...(focus ? { selection: { anchor: range.from } } : {}),
    effects: Wordgard.scrollIntoView(range.from, focus ? SCROLL_OPTIONS : { y: 'start' }),
  });
  if (focus) {
    editor.focus();
  }
  return true;
};

const commentAt = (comments: readonly CommentRange[], pos: number): CommentRange | undefined =>
  comments.find((comment) => comment.from <= pos && pos <= comment.to);

const closestTo = (comments: readonly CommentRange[], pos: number): CommentRange | undefined =>
  comments.reduce<CommentRange | undefined>((closest, comment) => {
    const distance = Math.min(Math.abs(comment.from - pos), Math.abs(comment.to - pos));
    const best = closest && Math.min(Math.abs(closest.from - pos), Math.abs(closest.to - pos));
    return best === undefined || distance < best ? comment : closest;
  }, undefined);

/**
 * Comment ranges in a Wordgard editor, kept as Automerge cursor anchors by the caller: highlights them, makes new ones
 * from the selection with `Mod-'`, and reports clicks, caret moves and collapsed ranges. It knows nothing of where the
 * anchors are stored.
 */
export const comments = (options: CommentsOptions): GardState.Extension => {
  const {
    accessor,
    readonly = false,
    getComments,
    subscribe,
    onCreate,
    onDelete,
    onUpdate,
    onChange,
    onSelect,
    onActivate,
  } = options;

  const resolve = (state: GardState): CommentRange[] =>
    getComments().flatMap(({ id, cursor }) => {
      const range = fromCursorRange(accessor, state.doc, cursor);
      return range ? [{ id, ...range }] : [];
    });

  const sync = Wordgard.Plugin.define((editor) => {
    let unsubscribe: (() => void) | undefined;
    const refresh = () => editor.dispatch({ effects: setComments.of(resolve(editor.state)) });
    // The host's callbacks may notify synchronously, an update may not dispatch, and the shared text holds a local edit
    // only once the update has written it.
    const defer = (task: () => void) =>
      queueMicrotask(() => {
        if (unsubscribe) {
          task();
        }
      });
    // Read when it fires: the caret may have moved since (a thread revealed from the list), and once the editor has lost
    // focus or disconnected the report would select a thread for a caret the user has left.
    const select = debounce(() => {
      if (!unsubscribe || !editor.hasFocus) {
        return;
      }
      const { comments } = editor.state.field(commentsField);
      const pos = editor.state.selection.head;
      onSelect?.({ current: commentAt(comments, pos)?.id, closest: closestTo(comments, pos)?.id });
    }, 200);

    const start = () => {
      if (!unsubscribe) {
        unsubscribe = subscribe(refresh);
        // Creation and connection happen inside an update, where the plugin may not dispatch.
        defer(refresh);
      }
    };
    const stop = () => {
      unsubscribe?.();
      unsubscribe = undefined;
    };
    // Wordgard connects a plugin added by reconfiguring before it creates it, so that plugin never sees `connect`.
    start();

    return {
      connect: start,
      disconnect: stop,
      remove: stop,
      update: (update) => {
        // A comment whose text was deleted has nothing left to anchor to.
        const reported = update.startState.field(commentsField).collapsed;
        const deleted = update.state.field(commentsField).collapsed.filter((id) => !reported.includes(id));
        if (deleted.length > 0) {
          defer(() => deleted.forEach((id) => onDelete?.({ id })));
        }

        const restored = update.transactions.flatMap((tr) =>
          tr.effects.flatMap((effect) => (effect.is(restoreComment) ? [effect.value.id] : [])),
        );
        if (restored.length > 0) {
          defer(() =>
            editor.state
              .field(commentsField)
              .comments.filter((comment) => restored.includes(comment.id) && comment.from < comment.to)
              .forEach(({ id, from, to }) =>
                onUpdate?.({ id, cursor: toCursorRange(accessor, editor.state.doc, from, to) }),
              ),
          );
        }

        // Positions mapped through a peer's reconciled edit can drift, and an anchor whose text has just arrived can
        // resolve now: the stored cursors say where each comment is.
        if (update.transactions.some((tr) => tr.docChanged && tr.annotation(Transaction.remote))) {
          defer(refresh);
        }
        if (update.docChanged) {
          defer(() => onChange?.());
        }
        if (update.selectionSet && editor.hasFocus) {
          select();
        }
      },
    };
  });

  const createComment = (editor: Wordgard): boolean => {
    const { from, to, empty } = editor.state.selection;
    if (readonly || empty || !onCreate) {
      return false;
    }
    onCreate({ cursor: toCursorRange(accessor, editor.state.doc, from, to) });
    return true;
  };

  return [
    commentsField,
    sync,
    // Undoing a deletion brings back the comments it collapsed.
    history.invertedEffects.of((tr) =>
      tr.docChanged
        ? (tr.startState.field(commentsField, false)?.comments ?? [])
            .filter((comment) => {
              const range = mapRange(comment, tr.changes);
              return comment.from < comment.to && range.from === range.to;
            })
            .map((comment) => restoreComment.of(comment))
        : [],
    ),
    readonly || !onCreate ? [] : commentCreator.of(createComment),
    KeyBinding.of({ key: "Mod-'", run: createComment }),
    Wordgard.domEventHandler('click', (event, editor) => {
      const target = event.target instanceof Element ? event.target.closest('[data-comment-id]') : null;
      const id = target?.getAttribute('data-comment-id');
      if (!id) {
        return false;
      }
      editor.dispatch({ effects: setCurrent.of(id) });
      onActivate?.(id);
      return false;
    }),
    Decoration.Range.source.of((state) => {
      const { comments, current } = state.field(commentsField);
      return Decoration.Range.set(
        comments
          .filter((comment) => comment.from < comment.to)
          .map((comment): [Decoration.Range, number, number] => [
            Decoration.Range.wrapper('span', {
              attributes: {
                'class': 'dx-comment',
                'data-comment-id': comment.id,
                'data-current': comment.id === current ? '1' : '0',
              },
            }),
            comment.from,
            comment.to,
          ])
          .sort(([, a], [, b]) => a - b),
      );
    }),
    Wordgard.theme({
      '.dx-comment': {
        backgroundColor: 'var(--color-teal-bg)',
        color: 'var(--color-neutral-50)',
        cursor: 'pointer',
      },
      '.dx-comment[data-current="1"]': {
        backgroundColor: 'var(--color-orange-bg)',
      },
    }),
  ];
};

/** Whether `createCommentCommand` can comment on a selection here: the editor has `comments()`, which takes new ones. */
export const canCreateComment = (state: GardState): boolean => state.facet(commentCreator.reader).length > 0;

/** A command a toolbar button runs to comment on the selection, as `Mod-'` does; false without `comments()`. */
export const createCommentCommand = (editor: Wordgard): boolean =>
  editor.state.facet(commentCreator.reader).some((create) => create(editor));
