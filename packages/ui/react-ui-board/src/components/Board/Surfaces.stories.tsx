//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { type ReactNode, useMemo, useRef, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { DSL } from '@dxos/diagram';
import { EXEMPLARS } from '@dxos/diagram/testing';
import { Scene2DView } from '@dxos/react-ui-canvas';
import { Dnd } from '@dxos/react-ui-dnd';
import { Editor } from '@dxos/react-ui-editor';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import {
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
} from '@dxos/ui-editor';

import { translations } from '#translations';

import { Board } from './Board.tsx';
import { type Layout } from './engine.ts';
import { type Tracks } from './tracks.ts';

const DOCUMENT = [
  '# Release plan',
  '',
  'Double-click to edit. The wheel **scrolls the board** until then, and the document after.',
  '',
  ...Array.from({ length: 30 }, (_, index) => `- Step ${index + 1}: review the notes and update the diagram.`),
].join('\n');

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
    ],
    [themeMode],
  );
  return (
    <Editor.Root>
      <Editor.View classNames='h-full' extensions={extensions} value={value} onChange={setValue} />
    </Editor.Root>
  );
};

/** A diagram that pans and zooms by wheel. */
const DiagramSurface = ({ exemplar }: { exemplar: 'links' | 'subscene' }) => {
  const document = useMemo(() => DSL.readScenes(EXEMPLARS[exemplar]).document, [exemplar]);
  return <Scene2DView classNames='h-full' document={document} />;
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
  parameters: { layout: 'fullscreen', translations },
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

const centre = (element: HTMLElement): [number, number] => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return [left + width / 2, top + height / 2];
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
    await expect(content(canvasElement, 'diagram')).toHaveAttribute('inert');
    await expect(editor()).toHaveFocus();

    // 5. A double-click on one of the tile's own buttons does not go in.
    await userEvent.keyboard('{Escape}');
    await userEvent.dblClick(within(diagramTile).getByRole('button', { name: /drag/i }));
    await expect(content(canvasElement, 'diagram')).toHaveAttribute('inert');
  },
};
