//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as ProcessManagerPlugin from '@dxos/app-framework/ProcessManagerPlugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import { Filter } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { useQuery } from '@dxos/react-client/echo';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import { type LayoutName, layoutTemplate } from '@dxos/react-ui-slides/dialect';
import * as Button from '@dxos/react-ui/Button';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { translations as reactUiTranslations } from '@dxos/react-ui/translations';
import { Text } from '@dxos/schema';

import { translations } from '#translations';
import { Presentation } from '#types';

import { DefaultTemplateArticle } from './DefaultTemplateArticle.tsx';

type StoryArgs = {
  layout: LayoutName;
  /** A layout the article is given in the first one's place while it stays mounted, as a host's surface does. */
  next?: LayoutName;
};

const DefaultStory = ({ layout: initial, next }: StoryArgs) => {
  const [layout, setLayout] = useState(initial);
  const { space } = useClientStory();
  const [presentation] = useQuery(space?.db, Filter.type(Presentation.Presentation));
  // The pages the presentation keeps, beside the editor, so a test reads what an edit added.
  const copies = useQuery(space?.db, Filter.type(Presentation.Template));
  // A query answers with the objects, and is not asked again when one of them is edited.
  const [copy] = useObject(copies.at(0));
  if (!presentation) {
    return <Loading />;
  }

  return (
    <div className='grid grid-rows-[1fr_min-content] size-full'>
      <DefaultTemplateArticle role='article' presentation={presentation} layout={layout} />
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
  title: 'plugins/plugin-presenter/containers/DefaultTemplateArticle',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withClientProvider({
      types: [Presentation.Presentation, Presentation.Slide, Presentation.Template, Text.Text],
      createIdentity: true,
      createSpace: true,
      onCreateSpace: async ({ space }) => {
        space.db.add(Presentation.make({ name: 'Demo', slides: ['# One'] }));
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
  args: { layout: 'two-cols' },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

const LOAD_TIMEOUT = { timeout: 10_000 };

export const Default: Story = {};

/**
 * A layout is not changed: the first edit adds a copy of its page to the presentation, and that edit and the ones
 * after it are written to the one copy.
 */
export const CopyTest: Story = {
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
export const SwitchTest: Story = {
  args: { next: 'three-cols' },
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
