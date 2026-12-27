//
// Copyright 2024 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Atom from 'effect/reactivity/Atom';
import React, { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { useAttentionAttributes } from '@dxos/react-ui-attention';
import { withAttention } from '@dxos/react-ui-attention/testing';
import { MenuBuilder, TOOLBAR_OVERFLOW_ID } from '@dxos/react-ui-menu';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import {
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
  documentSlots,
  formattingKeymap,
} from '@dxos/ui-editor';
import { type EditorViewMode } from '@dxos/ui-editor/types';

import { translations } from '#translations';

import { Editor, EDITOR_TOOLBAR_INSERT_GROUP } from '../components/index.ts';
import { type UseTextEditorProps } from '../hooks/index.ts';

/** What a consumer adds without owning the toolbar: an insert action in the editor's insert group, and a menu item. */
const consumerActions = Atom.make(() =>
  MenuBuilder.make()
    .subgraph(
      MenuBuilder.extend(EDITOR_TOOLBAR_INSERT_GROUP, (group) =>
        group.action(
          'column',
          { label: 'Start next column', icon: 'ph--columns--regular', testId: 'editor.toolbar.column' },
          () => {},
        ),
      ),
    )
    .subgraph(
      MenuBuilder.extend(TOOLBAR_OVERFLOW_ID, (group) =>
        group.action('export', { label: 'Export', icon: 'ph--export--regular' }, () => {}),
      ),
    )
    .build(),
);

const DOCUMENT_ID = 'document';

type StoryArgs = {
  placeholder?: string;
  viewMode?: EditorViewMode;
  extended?: boolean;
  asMenu?: boolean;
} & UseTextEditorProps;

const DefaultStory = ({ autoFocus, initialValue, placeholder, viewMode = 'source', extended, asMenu }: StoryArgs) => {
  const themeMode = Hooks.useThemeMode();
  // The toolbar and editor are one attendable, so focus in either (or in a menu the toolbar opens) keeps it attended.
  const attentionAttrs = useAttentionAttributes(DOCUMENT_ID);

  const extensions = useMemo(
    () => [
      createBasicExtensions({
        placeholder,
        lineWrapping: true,
        readOnly: viewMode === 'readonly',
        search: true,
      }),
      createThemeExtensions({
        themeMode,
        syntaxHighlighting: true,
        slots: documentSlots,
      }),
      createMarkdownExtensions(),
      viewMode === 'source' ? [] : decorateMarkdown(),
      formattingKeymap(),
    ],
    [viewMode, themeMode, placeholder],
  );

  return (
    <Editor.Root extensions={extensions} viewMode={viewMode}>
      <div className='contents' {...attentionAttrs}>
        <Editor.Content>
          {asMenu ? (
            // The same graph as a menu: each toolbar group is a submenu, the overflow group one more.
            <Editor.ToolbarMenu customActions={extended ? consumerActions : undefined}>
              <Button.Root data-testid='editor.menu' icon='ph--text-aa--regular' label='Format' classNames='m-1' />
            </Editor.ToolbarMenu>
          ) : (
            <Editor.Toolbar
              classNames='dx-document'
              attendableId={DOCUMENT_ID}
              customActions={extended ? consumerActions : undefined}
            />
          )}
          <div className='dx-expand dx-document dx-base-surface'>
            <Editor.View autoFocus={autoFocus} initialValue={initialValue} selectionEnd />
          </div>
        </Editor.Content>
      </div>
    </Editor.Root>
  );
};

/** An editor with no toolbar of its own: the toolbar stands above it while it is in use. */
const FloatingStory = ({ initialValue, placeholder }: StoryArgs) => {
  const themeMode = Hooks.useThemeMode();
  const extensions = useMemo(
    () => [
      createBasicExtensions({ placeholder, lineWrapping: true }),
      createThemeExtensions({ themeMode, syntaxHighlighting: true }),
      createMarkdownExtensions(),
      decorateMarkdown(),
      formattingKeymap(),
    ],
    [themeMode, placeholder],
  );

  return (
    <div className='grid place-content-center gap-4 size-full'>
      <div className='w-[30rem] h-40 rounded-sm border border-separator' data-testid='editor'>
        <Editor.Root extensions={extensions}>
          <Editor.View initialValue={initialValue} />
          <Editor.FloatingToolbar showSearch={false} />
        </Editor.Root>
      </div>
      <Button.Root data-testid='elsewhere' label='Elsewhere' classNames='justify-self-start' />
    </div>
  );
};

const meta = {
  title: 'ui/react-ui-editor/EditorToolbar',
  render: DefaultStory,
  decorators: [withAttention(DOCUMENT_ID), withRegistry, withTheme(), withLayout({ layout: 'column' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...menuTranslations],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    autoFocus: true,
    placeholder: 'Text...',
    initialValue: '# Demo\n\nThis is a **document**.\n\n',
  },
};

/** A consumer extends the editor's insert group and the overflow menu. */
export const Extended: Story = {
  args: { ...Default.args, extended: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId('editor.toolbar.column')).toBeVisible());
    // Format and Insert show their buttons while they fit.
    await expect(canvas.getByTestId('editor.toolbar.strong')).toBeVisible();
    await expect(canvas.queryByTestId('editor.toolbar.format')).toBeNull();
    await userEvent.click(canvas.getByTestId('toolbar.overflow'));
    await expect(await within(document.body).findByRole('menuitem', { name: 'Export' })).toBeVisible();
  },
};

/** The editor toolbar's actions as a menu, extended by the same consumer. */
export const Menu: Story = {
  args: { ...Default.args, extended: true, asMenu: true },
  play: async ({ canvasElement }) => {
    const body = within(document.body);
    await userEvent.click(await within(canvasElement).findByTestId('editor.menu'));
    await userEvent.click(await body.findByRole('menuitem', { name: 'Format' }));
    await expect(await body.findByRole('menuitemcheckbox', { name: /Bold/ })).toBeVisible();
  },
};

/**
 * The toolbar in a popup above the editor, for an editor with no room for one of its own.
 *
 * Test:
 * 1. Click in the editor: the toolbar appears above it.
 * 2. Select a word and press Bold: the word is bold, and the caret is still in the editor.
 * 3. Open the heading menu and choose a level: the toolbar stays while the menu is open.
 * 4. Click "Elsewhere": the toolbar goes.
 */
export const Floating: Story = {
  render: FloatingStory,
  args: {
    placeholder: 'Text...',
    initialValue: 'This is a document.',
  },
};

export const FloatingTest: Story = {
  ...Floating,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    const content = await canvas.findByRole('textbox');
    // 1. No toolbar until the editor is in use.
    await expect(body.queryByTestId('editor.floating-toolbar')).toBeNull();
    await userEvent.click(content);
    const toolbar = await body.findByTestId('editor.floating-toolbar');
    // 2. It stands above the editor.
    await waitFor(() =>
      expect(toolbar.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        canvas.getByTestId('editor').getBoundingClientRect().top + 1,
      ),
    );
    // 3. A press on the toolbar formats the selection and leaves focus in the editor.
    await userEvent.click(await within(toolbar).findByTestId('editor.toolbar.strong'));
    await waitFor(() => expect(content.textContent).toContain('**'));
    await expect(content.contains(document.activeElement)).toBe(true);
    await waitFor(() =>
      expect(within(toolbar).getByTestId('editor.toolbar.strong')).toHaveAttribute('aria-pressed', 'true'),
    );
    // 4. It goes when focus leaves the editor.
    await userEvent.click(canvas.getByTestId('elsewhere'));
    await waitFor(() => expect(body.queryByTestId('editor.floating-toolbar')).toBeNull());
  },
};
