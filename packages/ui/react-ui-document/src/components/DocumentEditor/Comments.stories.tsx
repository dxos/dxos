//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useMemo, useSyncExternalStore } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Leaf } from 'wordgard/doc';
import { Wordgard } from 'wordgard/editor';
import { GardState } from 'wordgard/state';

import { createObject } from '@dxos/echo-client';
import { Doc } from '@dxos/echo-doc';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Button from '@dxos/react-ui/Button';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';

import { translations } from '#translations';

import {
  type CommentAnchor,
  automerge,
  automergeDoc,
  comments,
  createBasicExtensions,
  createCommentCommand,
} from '../../extensions/index.ts';
import { getRangeText, updateDoc } from '../../model/index.ts';
import { DocumentEditor } from './DocumentEditor.tsx';

const initialContent = [
  '<h1>Comments</h1>',
  "<p>Select text in either editor and press <strong>Comment</strong> (or Mod-'): the range is stored as Automerge ",
  'cursors, so the other editor highlights the same words and both keep them as the text changes.</p>',
  '<p>A range can span blocks; its thread is named with a space where the block break is.</p>',
].join('');

/** The anchors both editors share, as the database holds a document's threads. */
class AnchorStore {
  #anchors: CommentAnchor[] = [];
  #sinks = new Set<() => void>();
  // Counts up so a deleted thread's id is never given to a new one.
  #next = 1;

  getComments = (): CommentAnchor[] => this.#anchors;

  subscribe = (sink: () => void): (() => void) => {
    this.#sinks.add(sink);
    return () => this.#sinks.delete(sink);
  };

  onCreate = ({ cursor }: { cursor: string }) => {
    this.#set([...this.#anchors, { id: `thread-${this.#next++}`, cursor }]);
  };

  onDelete = ({ id }: { id: string }) => {
    this.#set(this.#anchors.filter((anchor) => anchor.id !== id));
  };

  #set(anchors: CommentAnchor[]) {
    this.#anchors = anchors;
    this.#sinks.forEach((sink) => sink());
  }
}

type EditorColumnProps = { accessor: Doc.Accessor; store: AnchorStore; autoFocus?: boolean };

const EditorColumn = ({ accessor, store, autoFocus }: EditorColumnProps) => {
  const extensions = useMemo(
    () => [createBasicExtensions(), automerge(accessor), comments({ accessor, ...store })],
    [accessor, store],
  );
  const initialValue = useMemo(() => automergeDoc(accessor), [accessor]);
  return (
    <DocumentEditor.Root>
      <div className='flex flex-col overflow-hidden border-e border-separator' data-testid='document.column'>
        <DocumentEditor.Toolbar alwaysActive classNames='border-b border-separator' />
        <DocumentEditor.View extensions={extensions} initialValue={initialValue} autoFocus={autoFocus} />
        <DocumentEditor.SelectionToolbar />
      </div>
    </DocumentEditor.Root>
  );
};

/** The threads, each named after the text its anchor covers. */
const ThreadList = ({ accessor, store }: { accessor: Doc.Accessor; store: AnchorStore }) => {
  const anchors = useSyncExternalStore(store.subscribe, store.getComments);
  // A quote changes with the text as well as with the anchors.
  const subscribeText = useCallback(
    (sink: () => void) => {
      accessor.handle.addListener('change', sink);
      return () => accessor.handle.removeListener('change', sink);
    },
    [accessor],
  );
  useSyncExternalStore(subscribeText, () => accessor.handle.doc());
  return (
    <ul className='flex flex-col gap-2 p-2 overflow-auto' data-testid='document.threads'>
      {anchors.map(({ id, cursor }) => (
        <li key={id} className='p-2 rounded-sm bg-group-surface' data-testid={id}>
          {getRangeText(accessor, cursor)}
        </li>
      ))}
    </ul>
  );
};

const findEditor = (element: Element): Wordgard | null => {
  const root = element.querySelector('wordgard-editor');
  return root ? Wordgard.findFromDOM(root) : null;
};

/** Two editors bound to one ECHO text, sharing one set of comment anchors; the threads on the right. */
const DefaultStory = () => {
  const accessor = useMemo(() => {
    const accessor = Doc.createAccessor(createObject(Text.make()), ['content']);
    updateDoc(accessor, GardState.create({ doc: initialContent, config: createBasicExtensions() }).doc);
    return accessor;
  }, []);
  const store = useMemo(() => new AnchorStore(), []);

  return (
    <div className='grid grid-cols-[1fr_1fr_16rem] size-full overflow-hidden bg-base-surface text-fg'>
      <EditorColumn accessor={accessor} store={store} autoFocus />
      <EditorColumn accessor={accessor} store={store} />
      <div className='flex flex-col overflow-hidden'>
        <Button.Root
          classNames='m-2'
          data-testid='document.comment'
          onClick={() => {
            const editor = [...document.querySelectorAll('wordgard-editor')]
              .map((root) => Wordgard.findFromDOM(root))
              .find((candidate) => candidate && !candidate.state.selection.empty);
            if (editor) {
              createCommentCommand(editor);
            }
          }}
        >
          Comment
        </Button.Root>
        <ThreadList accessor={accessor} store={store} />
      </div>
    </div>
  );
};

/** Changes reach the other editor through ECHO's change notifications, which a background tab throttles. */
const timeout = 5_000;

const meta = {
  title: 'ui/react-ui-document/Comments',
  render: DefaultStory,
  decorators: [withTheme(), withRegistry, withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...menuTranslations],
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/** Select text in either editor, then press Add comment in the toolbar beside it, or Comment on the right. */
export const Default: Story = {};

/**
 * Test:
 * 1. A comment made in one editor highlights the same words in the other.
 * 2. Its thread is named after those words.
 * 3. Text typed before the comment in the other editor leaves the highlight on the same words.
 */
export const Lifecycle: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [left, right] = await canvas.findAllByTestId('document.column');
    const editorA = findEditor(left);
    const editorB = findEditor(right);
    await expect(editorA).not.toBeNull();
    await expect(editorB).not.toBeNull();
    if (!editorA || !editorB) {
      return;
    }
    await waitFor(() => expect(right).toHaveTextContent('Comments'), { timeout });

    // The heading's text: positions 1..9 cover "Comments".
    editorA.dispatch({ selection: { anchor: 1, head: 9 } });
    await userEvent.click(canvas.getByTestId('document.comment'));
    await waitFor(() => expect(right.querySelector('[data-comment-id="thread-1"]')).toHaveTextContent('Comments'), {
      timeout,
    });
    await expect(canvas.getByTestId('thread-1')).toHaveTextContent('Comments');

    editorB.dispatch({ changes: { from: 1, insert: [Leaf.text('Two ')] } });
    await waitFor(() => expect(left).toHaveTextContent('Two Comments'), { timeout });
    await expect(left.querySelector('[data-comment-id="thread-1"]')).toHaveTextContent(/^Comments$/);
  },
};

/**
 * Test:
 * 1. Selected text shows the toolbar beside it; Bold applies to the selection and leaves the toolbar open.
 * 2. Add comment makes a thread of the selected words.
 * 3. Escape closes it.
 * 4. Link opens the link form with the focus in it, which closes the toolbar.
 */
export const SelectionToolbar: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const [left] = await canvas.findAllByTestId('document.column');
    const editor = findEditor(left);
    if (!editor) {
      throw new Error('Missing editor.');
    }
    const shown = () => body.queryByTestId('document.selection-toolbar');

    editor.focus();
    await expect(shown()).toBeNull();
    editor.dispatch({ selection: { anchor: 1, head: 9 } });
    await waitFor(() => expect(shown()).toBeVisible());

    const toolbar = within(await body.findByTestId('document.selection-toolbar'));
    await userEvent.click(toolbar.getByTestId('document.toolbar.strong'));
    await waitFor(() => expect(left.querySelector('h1 strong')).toHaveTextContent('Comments'));
    await expect(shown()).toBeVisible();

    await userEvent.click(toolbar.getByTestId('document.toolbar.comment'));
    await waitFor(() => expect(canvas.getByTestId('thread-1')).toHaveTextContent('Comments'), { timeout });

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(shown()).toBeNull());

    editor.focus();
    editor.dispatch({ selection: { anchor: 1 } });
    // The editor draws a selection later, so two at once would leave the browser's as it was.
    await waitFor(() => expect(canvasElement.ownerDocument.getSelection()?.isCollapsed).toBe(true));
    editor.dispatch({ selection: { anchor: 1, head: 9 } });
    await waitFor(() => expect(shown()).toBeVisible());
    await userEvent.click(
      within(await body.findByTestId('document.selection-toolbar')).getByTestId('document.toolbar.link'),
    );
    const form = await body.findByTestId('document.link-form');
    await waitFor(() => expect(form.contains(document.activeElement)).toBe(true));
    await waitFor(() => expect(shown()).toBeNull());
  },
};
