//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as ProcessManagerPlugin from '@dxos/app-framework/ProcessManagerPlugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import { Filter } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { useQuery } from '@dxos/react-client/echo';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import { type LayoutName, type Template, gridTemplate, layoutTemplate } from '@dxos/react-ui-slides/dialect';
import * as Button from '@dxos/react-ui/Button';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { translations as reactUiTranslations } from '@dxos/react-ui/translations';
import { Text } from '@dxos/schema';

import { translations } from '#translations';
import { DefaultTemplate, Presentation } from '#types';

import { TemplateArticle } from './TemplateArticle.tsx';

/** A title over one cell, which holds three cards in a grid of its own. */
const PAGE = gridTemplate({ name: 'Cards', cols: [1], rows: [1], title: 8, gap: 2, block: 42 });
const CARDS: Template = {
  ...PAGE,
  cells: PAGE.cells.map((cell) =>
    cell.id === 'a1'
      ? {
          ...cell,
          id: 'cards',
          grid: {
            cols: [
              { unit: 'fr', value: 1 },
              { unit: 'rem', value: 2, role: 'gutter' },
              { unit: 'fr', value: 1 },
              { unit: 'rem', value: 2, role: 'gutter' },
              { unit: 'fr', value: 1 },
            ],
            rows: [{ unit: 'fr', value: 1 }],
            cells: [
              { id: 'a1', col: 0, row: 0, colSpan: 1, rowSpan: 1 },
              { id: 'b1', col: 2, row: 0, colSpan: 1, rowSpan: 1 },
              { id: 'c1', col: 4, row: 0, colSpan: 1, rowSpan: 1 },
            ],
          },
        }
      : cell,
  ),
};

const DefaultStory = () => {
  const { space } = useClientStory();
  const [template] = useQuery(space?.db, Filter.type(Presentation.Template));
  // What is stored, beside the editor, so a test reads what an edit wrote.
  const [stored] = useObject(template);
  if (!template) {
    return <Loading />;
  }

  return (
    <div className='grid grid-rows-[1fr_min-content] size-full'>
      <TemplateArticle role='article' attendableId='story' subject={template} />
      <p
        data-testid='presenter.template.stored'
        data-width={stored?.width}
        data-unit={stored?.unit}
        data-cols={stored?.cols.length}
        className='p-1 text-xs text-description bg-base-surface'
      >
        {stored?.name} {stored?.width} × {stored?.height}
      </p>
    </div>
  );
};

type LayoutStoryArgs = {
  layout?: LayoutName;
  /** A layout the article is given in the first one's place while it stays mounted, as a host's surface does. */
  next?: LayoutName;
};

/** One of the layouts every presentation has, opened in the article; beside it, the copies its edits added. */
const LayoutStory = ({ layout: initial = 'two-cols', next }: LayoutStoryArgs) => {
  const [layout, setLayout] = useState(initial);
  const { space } = useClientStory();
  const [presentation] = useQuery(space?.db, Filter.type(Presentation.Presentation));
  // The pages an edit added: every kept page but the one the story starts with.
  const copies = useQuery(space?.db, Filter.type(Presentation.Template)).filter(
    (template) => template.name !== CARDS.name,
  );
  // A query answers with the objects, and is not asked again when one of them is edited.
  const [copy] = useObject(copies.at(0));
  const subject = useMemo(
    () => (presentation ? DefaultTemplate.make(presentation, layout) : undefined),
    [presentation, layout],
  );
  if (!subject) {
    return <Loading />;
  }

  return (
    <div className='grid grid-rows-[1fr_min-content] size-full'>
      <TemplateArticle role='article' attendableId='story' subject={subject} />
      <p
        data-testid='presenter.default-template.copies'
        data-count={copies.length}
        data-name={copy?.name}
        data-names={copies.map((copy) => copy.name).join('|')}
        data-width={copy?.width}
        data-unit={copy?.unit}
        className='p-1 text-xs text-description bg-base-surface'
      >
        {copies.length} · {copy?.name} {copy?.width} × {copy?.height}
        {next && (
          <Button.Root data-testid='presenter.default-template.next' onClick={() => setLayout(next)}>
            {next}
          </Button.Root>
        )}
      </p>
    </div>
  );
};

const meta = {
  title: 'plugins/plugin-presenter/containers/TemplateArticle',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withClientProvider({
      types: [Presentation.Presentation, Presentation.Slide, Presentation.Template, Text.Text],
      createIdentity: true,
      createSpace: true,
      onCreateSpace: async ({ space }) => {
        space.db.add(
          Presentation.make({
            name: 'Demo',
            slides: [{ content: '# Status\n\n::a1::\n\nBuilt', template: Presentation.makeTemplate(CARDS) }],
          }),
        );
        await space.db.flush({ indexes: true });
      },
    }),
    // The article asks the host whether it is read-only, which a plugin manager answers.
    withPluginManager({ plugins: [ProcessManagerPlugin.make()] }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...reactUiTranslations],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

const LOAD_TIMEOUT = { timeout: 10_000 };

export const Default: Story = {};

/** Edits made in the page editor are written to the stored page: its size, its unit, and a column of the grid in a cell. */
export const StoredTest: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const stored = await canvas.findByTestId('presenter.template.stored', undefined, LOAD_TIMEOUT);
    await canvas.findByTestId('grid-editor.content', undefined, LOAD_TIMEOUT);
    await expect(stored).toHaveAttribute('data-width', '2560');

    // The grid in the cell is entered by its cell, and takes a column.
    const holder = await waitFor(() => {
      const cell = canvasElement.querySelector<HTMLElement>('[data-testid="grid-editor.cell"][data-cell="cards"]');
      if (!cell) {
        throw new Error('The cell that holds the cards is not drawn.');
      }
      return cell;
    }, LOAD_TIMEOUT);
    await userEvent.dblClick(holder);
    await waitFor(() => expect(canvas.getByTestId('grid-editor.path')).toHaveAttribute('data-depth', '1'));
    await expect(canvas.getByTestId('grid-editor.path')).toHaveTextContent('Grid / cards');

    // The unit and the size of the page are the page's own, and are stored with it.
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByTestId('template-editor.unit'));
    await userEvent.click(await body.findByTestId('template-editor.unit.0.5'));
    await waitFor(() => expect(stored).toHaveAttribute('data-unit', '0.5'));
    await userEvent.click(await canvas.findByTestId('template-editor.size'));
    await userEvent.click(await body.findByTestId('template-editor.size.4-3'));
    await waitFor(() => expect(stored).not.toHaveAttribute('data-width', '2560'));

    // Undo is the editor's, and what it puts back is stored too.
    await userEvent.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(stored).toHaveAttribute('data-width', '2560'));
    await expect(stored).toHaveAttribute('data-unit', '0.5');
  },
};

/** A layout every presentation has, in the page editor. */
export const Layout: Story = {
  render: LayoutStory,
};

/**
 * A layout is not changed: the first edit adds a copy of its page to the presentation, and that edit and the ones
 * after it are written to the one copy.
 */
export const LayoutCopyTest: Story = {
  render: LayoutStory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const copies = await canvas.findByTestId('presenter.default-template.copies', undefined, LOAD_TIMEOUT);
    await canvas.findByTestId('grid-editor.content', undefined, LOAD_TIMEOUT);
    const page = layoutTemplate('two-cols');

    // 1. Opening the layout adds nothing.
    await expect(copies).toHaveAttribute('data-count', '0');

    // 2. The first edit adds one page, named after the layout, which holds the edit.
    await userEvent.click(await canvas.findByTestId('template-editor.unit'));
    await userEvent.click(await body.findByTestId('template-editor.unit.0.5'));
    await waitFor(() => expect(copies).toHaveAttribute('data-count', '1'), LOAD_TIMEOUT);
    await expect(copies).toHaveAttribute('data-name', 'Two columns copy');
    await expect(copies).toHaveAttribute('data-unit', '0.5');
    await expect(copies).toHaveAttribute('data-width', String(page?.width));

    // 3. A later edit is written to that page, and adds no other.
    await userEvent.click(await canvas.findByTestId('template-editor.size'));
    await userEvent.click(await body.findByTestId('template-editor.size.4-3'));
    await waitFor(() => expect(copies).not.toHaveAttribute('data-width', String(page?.width)));
    await expect(copies).toHaveAttribute('data-count', '1');
    await expect(copies).toHaveAttribute('data-unit', '0.5');

    // 4. The layout is as it was.
    await expect(layoutTemplate('two-cols')).toEqual(page);
  },
};

/**
 * The copy belongs to the layout it was made from: given another layout while it stays mounted, the article shows
 * that layout, and an edit adds that layout's own copy rather than being written to the first one's.
 */
export const LayoutSwitchTest: Story = {
  render: () => <LayoutStory next='three-cols' />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const copies = await canvas.findByTestId('presenter.default-template.copies', undefined, LOAD_TIMEOUT);
    await canvas.findByTestId('grid-editor.content', undefined, LOAD_TIMEOUT);

    // 1. An edit to the first layout adds its copy.
    await userEvent.click(await canvas.findByTestId('template-editor.unit'));
    await userEvent.click(await body.findByTestId('template-editor.unit.0.5'));
    await waitFor(() => expect(copies).toHaveAttribute('data-count', '1'), LOAD_TIMEOUT);
    await expect(copies).toHaveAttribute('data-names', 'Two columns copy');

    // 2. The other layout adds nothing until it is edited, and its edit adds a copy of its own.
    await userEvent.click(canvas.getByTestId('presenter.default-template.next'));
    await userEvent.click(await canvas.findByTestId('template-editor.size'));
    await userEvent.click(await body.findByTestId('template-editor.size.4-3'));
    await waitFor(() => expect(copies).toHaveAttribute('data-count', '2'), LOAD_TIMEOUT);
    await expect(copies.getAttribute('data-names')?.split('|').sort()).toEqual([
      'Three columns copy',
      'Two columns copy',
    ]);
  },
};
