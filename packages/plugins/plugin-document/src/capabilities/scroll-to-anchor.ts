//
// Copyright 2025 DXOS.org
//

import { EditorView } from '@codemirror/view';
import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { log } from '@dxos/log';
import { Cursor, isRangeVisible, scrollCommentIntoView } from '@dxos/ui-editor/headless';

import { MarkdownCapabilities, MarkdownOperation } from '#types';

const SCROLL_OPTIONS = { y: 'start', yMargin: 96 } as const;

/** Reveals the anchor in a rich text editor; undefined when none shows the subject. */
const revealRich = Effect.fnUntraced(function* ({
  subject,
  anchor,
  focus = true,
  thread,
}: typeof MarkdownOperation.ScrollToAnchor.input.Type) {
  const [richEditors] = yield* Capability.getAll(MarkdownCapabilities.RichEditors);
  const entry = richEditors?.get(subject) ?? richEditors?.getByDocumentId(subject);
  if (!entry) {
    return undefined;
  }
  const threadId = thread ? (yield* Effect.promise(() => thread.load())).id : undefined;
  return entry.reveal({ anchor, thread: threadId }, { focus });
});

const handler: Operation.WithHandler<typeof MarkdownOperation.ScrollToAnchor> = MarkdownOperation.ScrollToAnchor.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ subject, anchor, focus = true, thread }) {
      const editorViews = yield* Capability.get(MarkdownCapabilities.EditorViews);
      // Views register under `attendableId ?? documentId`, and callers hold one or the other — a
      // companion knows its context plank's attendable id, the graph knows the object URI. Accept
      // either so a caller holding the id the view did not register under still reaches it.
      const entry = editorViews.get(subject) ?? editorViews.getByDocumentId(subject);
      if (!entry) {
        const rich = yield* revealRich({ subject, anchor, focus, thread });
        if (rich !== undefined) {
          return rich;
        }
        // Loud, because the failure is otherwise invisible: the comment stays highlighted on whichever
        // thread was current while the app-side selection has already moved on.
        log.warn('no editor view for anchor target', { subject });
        return false;
      }

      // When a thread ref is supplied, delegate to the shared editor helper which
      // scrolls (only if not already visible) and marks the comment current. The helper matches by
      // the thread's bare entity id (how the comment-sync extension keys its ranges), not its URI.
      if (thread) {
        const { id } = yield* Effect.promise(() => thread.load());
        scrollCommentIntoView(entry.view, id, SCROLL_OPTIONS);
        return true;
      }

      // A change proposed at a single offset (a pure insertion) anchors as a zero-width range, which
      // resolves only if both ends map; fall back to the start alone so those still reveal.
      const [from] = anchor.split(':');
      const range =
        Cursor.getRangeFromCursor(entry.view.state, anchor) ??
        Cursor.getRangeFromCursor(entry.view.state, `${from}:${from}`);
      if (!range) {
        return false;
      }

      // Without focus the view mirrors another's, such as a followed peer's: their top line goes to the top of this one.
      if (!focus) {
        entry.view.dispatch({ effects: EditorView.scrollIntoView(range.from, { y: 'start' }) });
        return true;
      }

      // Put the caret at the start of the change and take focus: the reader lands where the change is
      // and can type there, which a selection alone does not give them.
      entry.view.dispatch({
        selection: { anchor: range.from },
        ...(isRangeVisible(entry.view, range)
          ? {}
          : { effects: EditorView.scrollIntoView(range.from, SCROLL_OPTIONS) }),
      });
      entry.view.focus();
      return true;
    }),
  ),
);

export default handler;
