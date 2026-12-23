//
// Copyright 2026 DXOS.org
//

import { Decoration, KeyBinding, Wordgard } from 'wordgard/editor';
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
  /** The caret moved into a comment (`current`), or the nearest one changed (`closest`). */
  onSelect?: (props: { current?: string; closest?: string }) => void;
  /** A comment was clicked. */
  onActivate?: (id: string) => void;
};

/** `collapsed` lists the comments whose text an edit deleted, since the comments were last set. */
type CommentsState = { comments: readonly CommentRange[]; current?: string; collapsed: readonly string[] };

const setComments = Transaction.Effect.define<readonly CommentRange[]>();
const setCurrent = Transaction.Effect.define<string | undefined>();

/** The handlers that turn the selection into a comment, for the toolbar's command. */
const commentCreator = GardState.Facet.define<(editor: Wordgard) => boolean>();

const commentsField = GardState.Field.define<CommentsState>({
  name: 'comments',
  create: () => ({ comments: [], collapsed: [] }),
  update: (state, tr) => {
    let next = state;
    for (const effect of tr.effects) {
      if (effect.is(setComments)) {
        next = { ...next, comments: effect.value, collapsed: [] };
      } else if (effect.is(setCurrent)) {
        next = { ...next, current: effect.value };
      }
    }
    if (tr.docChanged && next === state) {
      // Text typed at either edge stays outside the comment.
      const comments = state.comments.map((comment) => {
        const from = tr.changes.mapPos(comment.from, 1);
        return { ...comment, from, to: Math.max(from, tr.changes.mapPos(comment.to, -1)) };
      });
      const collapsed = comments
        .filter(
          (comment, index) => comment.from === comment.to && state.comments[index].from < state.comments[index].to,
        )
        .map(({ id }) => id);
      next = { ...state, comments, collapsed: [...state.collapsed, ...collapsed] };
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
    ...(focus ? { selection: { anchor: comment.from } } : {}),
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
  const { accessor, readonly = false, getComments, subscribe, onCreate, onDelete, onSelect, onActivate } = options;

  const resolve = (state: GardState): CommentRange[] =>
    getComments().flatMap(({ id, cursor }) => {
      const range = fromCursorRange(accessor, state.doc, cursor);
      return range ? [{ id, ...range }] : [];
    });

  const select = debounce((state: GardState) => {
    const { comments } = state.field(commentsField);
    const pos = state.selection.head;
    onSelect?.({ current: commentAt(comments, pos)?.id, closest: closestTo(comments, pos)?.id });
  }, 200);

  const sync = Wordgard.Plugin.define((editor) => {
    let unsubscribe: (() => void) | undefined;
    const refresh = () => editor.dispatch({ effects: setComments.of(resolve(editor.state)) });
    return {
      connect: () => {
        unsubscribe = subscribe(refresh);
        refresh();
      },
      disconnect: () => {
        unsubscribe?.();
        unsubscribe = undefined;
      },
      update: (update) => {
        // A comment whose text was deleted has nothing left to anchor to.
        const reported = update.startState.field(commentsField).collapsed;
        update.state
          .field(commentsField)
          .collapsed.filter((id) => !reported.includes(id))
          .forEach((id) => onDelete?.({ id }));
        if (update.selectionSet && editor.hasFocus) {
          select(update.state);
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
    commentCreator.of(createComment),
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

/** A command a toolbar button runs to comment on the selection, as `Mod-'` does; false without `comments()`. */
export const createCommentCommand = (editor: Wordgard): boolean =>
  editor.state.facet(commentCreator.reader).some((create) => create(editor));
