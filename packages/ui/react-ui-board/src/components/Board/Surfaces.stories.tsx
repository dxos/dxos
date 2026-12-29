//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { type ReactNode, useMemo, useRef, useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { DSL } from '@dxos/diagram';
import { EXEMPLARS } from '@dxos/diagram/testing';
import { SceneEditor } from '@dxos/react-ui-canvas-editor';
import { SceneEditorStory } from '@dxos/react-ui-canvas-editor/testing';
import { Dnd } from '@dxos/react-ui-dnd';
import { Editor } from '@dxos/react-ui-editor';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { translations as uiTranslations } from '@dxos/react-ui/translations';
import {
  EditorView,
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
} from '@dxos/ui-editor';

import { translations } from '#translations';

import { Board } from './Board.tsx';
import { useBoardTile } from './BoardContext.ts';
import { type Layout } from './engine.ts';
import { type Tracks } from './tracks.ts';

const DOCUMENT = [
  '# Release plan',
  '',
  'Double-click to edit. The wheel **scrolls the board** until then, and the document after.',
  '',
  ...Array.from({ length: 30 }, (_, index) => `- Step ${index + 1}: review the notes and update the diagram.`),
].join('\n');

/** Called after the document's editor has updated for gaining or losing focus, which writes its selection to the page. */
const onEditorFocusChange = fn();

/** A markdown editor that fills its tile and scrolls inside it. */
const DocumentSurface = () => {
  const themeMode = Hooks.useThemeMode();
  const [value, setValue] = useState(DOCUMENT);
  const extensions = useMemo(
    () => [
      createBasicExtensions(),
      createThemeExtensions({ themeMode, slots: { scroller: { className: 'px-3 pb-3' } } }),
      createMarkdownExtensions(),
      decorateMarkdown(),
      EditorView.updateListener.of(({ focusChanged }) => {
        if (focusChanged) {
          onEditorFocusChange();
        }
      }),
    ],
    [themeMode],
  );
  return (
    <Editor.Root>
      <Editor.View classNames='h-full' extensions={extensions} value={value} onChange={setValue} />
    </Editor.Root>
  );
};

/** A diagram: a plain picture until its tile is entered, then its editor, with the grid and the tool bars. */
const DiagramSurface = ({ exemplar }: { exemplar: 'links' | 'subscene' }) => {
  const document = useMemo(() => DSL.readScenes(EXEMPLARS[exemplar]).document, [exemplar]);
  const { active } = useBoardTile('DiagramSurface');
  return (
    <SceneEditorStory document={document} role={active ? 'article' : 'section'}>
      <SceneEditor.Viewport>
        <SceneEditor.Navigation />
        <SceneEditor.Tools />
        <SceneEditor.Actions />
        <SceneEditor.ContextMenu />
        <SceneEditor.Notice />
      </SceneEditor.Viewport>
    </SceneEditorStory>
  );
};

const surfaces: { id: string; title: string; content: ReactNode }[] = [
  { id: 'document', title: 'Release plan', content: <DocumentSurface /> },
  { id: 'diagram', title: 'Architecture', content: <DiagramSurface exemplar='links' /> },
  { id: 'nested', title: 'Subsystem', content: <DiagramSurface exemplar='subscene' /> },
];

const DefaultStory = () => {
  const [layout, setLayout] = useState<Layout>({
    items: {
      document: { x: 0, y: 0, w: 1, h: 2 },
      diagram: { x: 1, y: 0, w: 2, h: 2 },
      nested: { x: 0, y: 2, w: 2, h: 2 },
    },
  });
  const [tracks, setTracks] = useState<Tracks>({ cols: { size: 24 }, rows: { size: 14 } });
  const selection = Hooks.useSelectionModel({ mode: 'multi' });
  const items = useRef(surfaces);

  return (
    <Dnd.Root>
      <Board.Root
        layout={layout}
        onChange={setLayout}
        mode='float'
        growth='both'
        tracks={tracks}
        onTracksChange={setTracks}
        selection={selection}
        keyboard
      >
        <Panel.Root>
          <Panel.Body asChild>
            <Board.Container>
              <Board.Viewport>
                <Board.Backdrop />
                <Board.Guides />
                <Board.Content>
                  {items.current.map((item) => (
                    <Board.Cell
                      key={item.id}
                      item={item}
                      layout={layout.items[item.id]}
                      title={<Card.Title truncate>{item.title}</Card.Title>}
                    >
                      {item.content}
                    </Board.Cell>
                  ))}
                </Board.Content>
              </Board.Viewport>
            </Board.Container>
          </Panel.Body>
        </Panel.Root>
      </Board.Root>
    </Dnd.Root>
  );
};

const meta = {
  title: 'ui/react-ui-board/Surfaces',
  render: DefaultStory,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations: [...translations, ...uiTranslations] },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * A document and diagrams on the working canvas. The wheel, a click and a drag are the board's until a double-click or
 * Enter goes into a tile; then they are the surface's, until Escape or a click elsewhere.
 */
export const Default: Story = {};

const tile = (canvasElement: HTMLElement, id: string): HTMLElement => {
  const element = canvasElement.querySelector<HTMLElement>(`[data-dx-board-tile="${id}"]`);
  if (!element) {
    throw new Error(`No tile: ${id}`);
  }
  return element;
};

const content = (canvasElement: HTMLElement, id: string): HTMLElement | null =>
  tile(canvasElement, id).querySelector<HTMLElement>('[data-dx-board-content]');

const focused = (): HTMLElement | null =>
  document.activeElement instanceof HTMLElement ? document.activeElement : null;

const centre = (element: HTMLElement): [number, number] => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return [left + width / 2, top + height / 2];
};

/** Where `element` is once the board has stopped scrolling. */
const restingPosition = async (element: HTMLElement): Promise<number[]> => {
  let position: number[] = [];
  await waitFor(
    () => {
      const last = position;
      const { left, top } = element.getBoundingClientRect();
      position = [left, top];
      return expect(position).toEqual(last);
    },
    { interval: 100 },
  );
  return position;
};

export const Test: Story = {
  play: async ({ canvasElement }) => {
    const editor = () => tile(canvasElement, 'document').querySelector<HTMLElement>('.cm-content');
    await waitFor(() => expect(editor()).not.toBeNull());
    const documentTile = tile(canvasElement, 'document');
    const diagramTile = tile(canvasElement, 'diagram');

    // 0. The board opens on its tiles.
    await waitFor(() =>
      expect(document.elementFromPoint(...centre(documentTile))?.closest('[data-dx-board-tile]')).toBe(documentTile),
    );

    // A surface has the tile's height, less its header.
    await expect(content(canvasElement, 'diagram')?.clientHeight).toBeGreaterThan(diagramTile.clientHeight * 0.8);

    // 1. Content is inert to begin with, and a click selects the tile without going into it.
    await expect(content(canvasElement, 'document')).toHaveAttribute('inert');
    await userEvent.click(documentTile);
    await expect(documentTile).toHaveAttribute('aria-selected', 'true');
    await expect(content(canvasElement, 'document')).toHaveAttribute('inert');

    // 2. A double-click goes into the document with the caret at the pointer, and its keys are then its own.
    await restingPosition(documentTile);
    const step = within(documentTile).getByText(/Step 3:/);
    const { left, top } = step.getBoundingClientRect();
    await userEvent.pointer({
      // A browser sends the events of inert content to what is behind it.
      target: documentTile,
      keys: '[MouseLeft][MouseLeft]',
      coords: { clientX: left + 1, clientY: top + 8 },
    });
    await expect(editor()).toHaveFocus();
    await expect(content(canvasElement, 'document')).not.toHaveAttribute('inert');
    await waitFor(() => expect(step.contains(document.getSelection()?.anchorNode ?? null)).toBe(true));
    await expect(documentTile).toBeInTheDocument();

    // 3. Escape comes back to the tile, and its content is inert again.
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(documentTile).toHaveFocus());
    await expect(content(canvasElement, 'document')).toHaveAttribute('inert');

    // 4. Enter goes into a tile too, and only one tile is entered at a time.
    await userEvent.keyboard('{ArrowRight}');
    await expect(diagramTile).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(content(canvasElement, 'diagram')).not.toHaveAttribute('inert');
    await expect(content(canvasElement, 'diagram')?.contains(document.activeElement)).toBe(true);
    await userEvent.dblClick(documentTile);
    await waitFor(() => expect(content(canvasElement, 'diagram')).toHaveAttribute('inert'));
    await expect(editor()).toHaveFocus();

    // 5. A double-click on one of the tile's own buttons does not go in.
    await userEvent.keyboard('{Escape}');
    await userEvent.dblClick(within(diagramTile).getByRole('button', { name: /drag/i }));
    await expect(content(canvasElement, 'diagram')).toHaveAttribute('inert');

    // 6. A diagram is a plain picture until it is entered, then an editor with its tools.
    const tools = () => within(diagramTile).queryByTestId('palette');
    await expect(tools()).toBeNull();
    await userEvent.dblClick(diagramTile);
    await waitFor(() => expect(tools()).not.toBeNull());
    const view = within(diagramTile).getByTestId('scene-view');

    // 7. A shape's label is edited in place, and focus is back on the canvas after.
    const shape = () => diagramTile.querySelector<HTMLElement>('[data-node-id="b"]');
    const label = shape()?.querySelector<HTMLElement>('[data-part="label"] *');
    if (!label) {
      throw new Error('No label');
    }
    await restingPosition(label);
    const [clientX, clientY] = centre(label);
    await userEvent.pointer({ target: label, keys: '[MouseLeft][MouseLeft]', coords: { clientX, clientY } });
    await waitFor(() => expect(within(diagramTile).getByTestId('part-editor')).toContainElement(focused()));
    await userEvent.keyboard('ub{Enter}');
    await waitFor(() => expect(shape()).toHaveTextContent('Bub'));
    await waitFor(() => expect(view).toHaveFocus());

    // 8. Escape first clears the selected shape, then leaves the tile, which is a picture of the edited diagram again.
    await userEvent.keyboard('{Escape}');
    await expect(view).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(diagramTile).toHaveFocus());
    await waitFor(() => expect(tools()).toBeNull());
    await expect(shape()).toHaveTextContent('Bub');

    // 9. A tool picked from a flyout, which opens outside the tile, leaves the tile entered; the editor's own bars
    //    scroll only themselves as they open, never the board.
    const position = await restingPosition(diagramTile);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(tools()).not.toBeNull());
    await userEvent.click(within(diagramTile).getByTestId('palette-group-Shapes-open'));
    const flyout = await within(document.body).findByTestId('palette-group-Shapes-tools');
    await userEvent.click(within(flyout).getAllByRole('button')[1]);
    await waitFor(() => expect(flyout).not.toBeInTheDocument());
    await expect(content(canvasElement, 'diagram')).not.toHaveAttribute('inert');
    await expect(await restingPosition(diagramTile)).toEqual(position);
  },
};

/** The caret stays at the pointer where the browser reports a selection only after the editor's own update. */
export const LateSelectionTest: Story = {
  play: async ({ canvasElement }) => {
    const held = fn();
    const hold = (event: Event) => {
      if (event.isTrusted) {
        event.stopImmediatePropagation();
        held();
      }
    };
    window.addEventListener('selectionchange', hold, true);
    try {
      const documentTile = tile(canvasElement, 'document');
      const step = await within(documentTile).findByText(/Step 3:/);
      // Selected first, as that moves the text under the pointer.
      await userEvent.click(documentTile);
      await restingPosition(documentTile);
      const { left, top } = step.getBoundingClientRect();
      onEditorFocusChange.mockClear();
      held.mockClear();
      await userEvent.pointer({
        target: documentTile,
        keys: '[MouseLeft][MouseLeft]',
        coords: { clientX: left + 1, clientY: top + 8 },
      });
      await expect(documentTile.querySelector('.cm-content')).toHaveFocus();
      await waitFor(() => expect(onEditorFocusChange).toHaveBeenCalled());
      await waitFor(() => expect(held).toHaveBeenCalled());
      document.dispatchEvent(new Event('selectionchange'));
      await expect(step.contains(document.getSelection()?.anchorNode ?? null)).toBe(true);
    } finally {
      window.removeEventListener('selectionchange', hold, true);
    }
  },
};
