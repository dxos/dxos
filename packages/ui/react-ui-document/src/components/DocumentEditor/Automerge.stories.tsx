//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useEffect, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Command, insertText } from 'wordgard/command';
import { Wordgard } from 'wordgard/editor';
import { GardState } from 'wordgard/state';

import { generateName } from '@dxos/display-name';
import { Obj, Query, Ref } from '@dxos/echo';
import { createObject } from '@dxos/echo-client';
import { Doc } from '@dxos/echo-doc';
import { useQuery, useResolveRef } from '@dxos/echo-react';
import { TestSchema } from '@dxos/echo/testing';
import * as Awareness from '@dxos/protocols/Awareness';
import { requirePublicKey } from '@dxos/protocols/buf';
import { useSpace } from '@dxos/react-client/echo';
import { useIdentity } from '@dxos/react-client/halo';
import { useClientStory, withMultiClientProvider } from '@dxos/react-client/testing';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { SyntaxHighlighter } from '@dxos/react-ui-syntax-highlighter';
import { Loading, withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import { hexToHue } from '@dxos/util';

import { translations } from '#translations';

import {
  type AwarenessProps,
  automerge,
  automergeDoc,
  awareness,
  createBasicExtensions,
} from '../../extensions/index.ts';
import { updateDoc } from '../../model/index.ts';
import { DocumentEditor } from './DocumentEditor.tsx';

const initialContent = [
  '<h1>Shared document</h1>',
  '<p>Both editors edit the same <strong>Automerge</strong> rich text: blocks are block markers and ',
  'formatting is <em>marks</em>, so concurrent edits merge structurally.</p>',
  '<ul><li><p>Type in either column.</p></li><li><p>Format, split or join blocks.</p></li></ul>',
].join('');

const options = { tables: true, codeHighlighting: true } as const;

/** Writes HTML into an empty rich-text field, as an import would. */
const seed = (accessor: Doc.Accessor, html: string) => {
  const state = GardState.create({ doc: html, config: createBasicExtensions(options) });
  updateDoc(accessor, state.doc);
};

type EditorColumnProps = {
  accessor: Doc.Accessor;
  /** Shares carets with the other peers when given. */
  presence?: Omit<AwarenessProps, 'accessor'>;
  autoFocus?: boolean;
};

const EditorColumn = ({ accessor, presence, autoFocus }: EditorColumnProps) => {
  const extensions = useMemo(
    () => [createBasicExtensions(options), automerge(accessor), presence ? awareness({ accessor, ...presence }) : []],
    [accessor, presence],
  );
  const initialValue = useMemo(() => automergeDoc(accessor), [accessor]);
  return (
    <DocumentEditor.Root>
      <div className='flex flex-col overflow-hidden border-e border-separator' data-testid='document.column'>
        <DocumentEditor.Toolbar alwaysActive classNames='border-b border-separator' />
        <DocumentEditor.View extensions={extensions} initialValue={initialValue} autoFocus={autoFocus} />
      </div>
    </DocumentEditor.Root>
  );
};

/** The stored spans, updated on every change to the field. */
const SpansPanel = ({ accessor }: { accessor: Doc.Accessor }) => {
  const read = () =>
    typeof Doc.getValue(accessor) === 'string' ? A.spans(accessor.handle.doc(), accessor.path.slice()) : [];
  const [spans, setSpans] = useState(read);
  useEffect(() => {
    const listener = () => setSpans(read());
    accessor.handle.addListener('change', listener);
    return () => accessor.handle.removeListener('change', listener);
  }, [accessor]);

  return (
    <div className='grid grid-rows-[minmax(0,1fr)] overflow-hidden' data-testid='document.spans'>
      <SyntaxHighlighter language='json' classNames='text-xs' fallback=''>
        {spans.map((span) => JSON.stringify(span)).join('\n')}
      </SyntaxHighlighter>
    </div>
  );
};

/** Two editors bound to one ECHO object in this process; the stored spans on the right. */
const DefaultStory = () => {
  const accessor = useMemo(() => {
    const accessor = Doc.createAccessor(createObject(Text.make()), ['content']);
    seed(accessor, initialContent);
    return accessor;
  }, []);

  return (
    <div className='grid grid-cols-3 size-full overflow-hidden bg-base-surface text-fg'>
      <EditorColumn accessor={accessor} autoFocus />
      <EditorColumn accessor={accessor} />
      <SpansPanel accessor={accessor} />
    </div>
  );
};

/** One peer's editor, bound to the object the space was created with. */
const EchoPeer = () => {
  const { spaceId } = useClientStory();
  const space = useSpace(spaceId);
  const [object] = useQuery(space?.db, Query.type(TestSchema.Expando, { type: 'wordgard' }));
  const content = useResolveRef(object?.content);
  const identity = useIdentity();
  const [accessor, setAccessor] = useState<Doc.Accessor>();
  useEffect(() => {
    if (!accessor && content) {
      setAccessor(Doc.createAccessor(content, ['content']));
    }
  }, [content, accessor]);

  const presence = useMemo((): EditorColumnProps['presence'] => {
    if (!space || !content || !identity) {
      return undefined;
    }
    const peerId = requirePublicKey(identity.identityKey).toHex();
    const hue = hexToHue(peerId);
    return {
      messenger: space,
      channel: Awareness.channelId('wordgard', content.id),
      peer: {
        peerId,
        info: {
          displayName: identity.profile?.displayName ?? generateName(peerId),
          lightColor: `var(--color-${hue}-border)`,
          darkColor: `var(--color-${hue}-border)`,
          hue,
        },
      },
    };
  }, [space, content, identity]);

  return (
    <div className='flex flex-col size-full overflow-hidden bg-base-surface text-fg'>
      {accessor && presence ? (
        <EditorColumn accessor={accessor} presence={presence} />
      ) : (
        <Loading data={{ content: !!content, identity: !!identity }} />
      )}
    </div>
  );
};

const findEditor = (element: Element): Wordgard | null => {
  const root = element.querySelector('wordgard-editor');
  return root ? Wordgard.findFromDOM(root) : null;
};

/** Inserts text at the end of the first textblock; `userEvent` typing does not reach Wordgard. */
const typeInto = (editor: Wordgard, text: string) => {
  const pos = editor.state.doc.content[0].length - 1;
  Command.dispatch(editor, insertText, { from: pos, to: pos, insert: text, userEvent: 'input.type' });
};

/** Changes reach the other editor through ECHO's change notifications, which a background tab throttles. */
const timeout = 5_000;

const meta = {
  title: 'ui/react-ui-document/Automerge',
  render: DefaultStory,
  decorators: [withTheme(), withRegistry, withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...menuTranslations],
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Test:
 * 1. Text typed in one editor appears in the other.
 * 2. Formatting applied in one editor appears in the other.
 */
export const Default: Story = {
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
    await waitFor(() => expect(right).toHaveTextContent('Shared document'), { timeout });

    typeInto(editorA, ' (edited)');
    await waitFor(() => expect(right).toHaveTextContent('Shared document (edited)'), { timeout });

    editorA.dispatch({ selection: { anchor: 1, head: 7 } });
    const strong = within(left).getByTestId('document.toolbar.strong');
    await userEvent.click(strong);
    await waitFor(() => expect(right.querySelector('wg-content h1 strong')).toHaveTextContent('Shared'), { timeout });
  },
};

/**
 * Two ECHO peers (in-memory clients, see `withMultiClientProvider`) replicating one object.
 *
 * Test:
 * 1. Both peers load the seeded document.
 * 2. Text typed on one peer replicates to the other.
 * 3. The focused peer's caret is drawn on the other.
 */
export const WithEcho: Story = {
  decorators: [
    withMultiClientProvider({
      numClients: 2,
      createIdentity: true,
      createSpace: true,
      types: [TestSchema.Expando],
      onCreateSpace: async ({ space }) => {
        const content = space.db.add(Obj.make(TestSchema.Expando, { content: '' }));
        seed(Doc.createAccessor(content, ['content']), initialContent);
        space.db.add(Obj.make(TestSchema.Expando, { type: 'wordgard', content: Ref.make(content) }));
      },
    }),
  ],
  render: EchoPeer,
  play: async ({ canvasElement }) => {
    const columns = await waitFor(
      async () => {
        const found = Array.from(canvasElement.querySelectorAll('[data-testid="document.column"]'));
        await expect(found).toHaveLength(2);
        return found;
      },
      { timeout: 15_000 },
    );
    for (const column of columns) {
      await waitFor(() => expect(column).toHaveTextContent('Shared document'), { timeout: 15_000 });
    }

    const editorA = findEditor(columns[0]);
    await expect(editorA).not.toBeNull();
    if (!editorA) {
      return;
    }
    typeInto(editorA, ' (peer A)');
    await waitFor(() => expect(columns[1]).toHaveTextContent('Shared document (peer A)'), { timeout: 15_000 });

    // Focusing peer A shares its caret; peer B draws it with peer A's name.
    editorA.focus();
    editorA.dispatch({ selection: { anchor: 1 } });
    await waitFor(() => expect(columns[1].querySelector('.wg-collab-caret')).toBeInstanceOf(HTMLElement), {
      timeout: 10_000,
    });
  },
};
