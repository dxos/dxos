//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { Editor } from '@dxos/react-ui-editor';
import { translations as editorTranslations } from '@dxos/react-ui-editor/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import {
  createBasicExtensions as createEditorExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
} from '@dxos/ui-editor';

import { translations } from '#translations';

import { createBasicExtensions } from '../../extensions/index.ts';
import { DocumentEditor } from './DocumentEditor.tsx';

/** One text in both formats: five gardens, one of them capitalised and one part of a longer word. */
const markdown = [
  '# Garden notes',
  '',
  'The **garden** grows what you plant in it.',
  '',
  '- Water the garden at dusk.',
  '- Ask the gardener about the kale.',
  '',
  'Leave the garden to rest in winter.',
  '',
].join('\n');

const html = [
  '<h1>Garden notes</h1>',
  '<p>The <strong>garden</strong> grows what you plant in it.</p>',
  '<ul><li><p>Water the garden at dusk.</p></li><li><p>Ask the gardener about the kale.</p></li></ul>',
  '<p>Leave the garden to rest in winter.</p>',
].join('');

type StoryProps = {
  readOnly?: boolean;
};

/** Markdown on the left and rich text on the right; the same search in each. */
const DefaultStory = ({ readOnly }: StoryProps) => {
  const themeMode = Hooks.useThemeMode();
  const markdownExtensions = useMemo(
    () => [
      createEditorExtensions({ search: true, readOnly, lineWrapping: true }),
      createThemeExtensions({ themeMode, slots: { scroller: { className: 'p-4' } } }),
      createMarkdownExtensions(),
      decorateMarkdown(),
    ],
    [themeMode, readOnly],
  );
  const documentExtensions = useMemo(() => createBasicExtensions(), []);

  return (
    <Layout.Grid cols={2} grow classNames='bg-base-surface text-fg'>
      <Editor.Root>
        <Panel.Root classNames='border-e border-separator' data-testid='markdown'>
          <Panel.Header>
            <Editor.Toolbar alwaysActive />
          </Panel.Header>
          <Panel.Body asChild>
            <Editor.View initialValue={markdown} extensions={markdownExtensions} />
          </Panel.Body>
        </Panel.Root>
      </Editor.Root>
      <DocumentEditor.Root>
        <Panel.Root data-testid='rich-text'>
          <Panel.Header>
            <DocumentEditor.Toolbar alwaysActive />
          </Panel.Header>
          <Panel.Body classNames='flex flex-col'>
            <DocumentEditor.View initialValue={html} extensions={documentExtensions} readOnly={readOnly} />
          </Panel.Body>
        </Panel.Root>
      </DocumentEditor.Root>
    </Layout.Grid>
  );
};

const meta = {
  title: 'ui/react-ui-document/Search',
  render: DefaultStory,
  decorators: [withTheme(), withRegistry, withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...menuTranslations, ...editorTranslations],
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<StoryProps>;

/** Search with the toolbar's magnifying glass or Cmd-F, in either format. */
export const Default: Story = {};

type Pane = {
  testId: string;
  /** The toolbar's button that opens the search. */
  open: string;
  /** The highlighted matches, and the selected one. */
  matches: string;
  current: string;
  /** The element that holds the text. */
  text: string;
};

const panes: Pane[] = [
  {
    testId: 'markdown',
    open: 'editor.toolbar.search',
    matches: '.cm-searchMatch',
    current: '.cm-searchMatch-selected',
    text: '.cm-content',
  },
  {
    testId: 'rich-text',
    open: 'document.toolbar.search',
    matches: '.dx-search-match',
    current: '.dx-search-match[data-current="1"]',
    text: 'wg-content',
  },
];

/** Opens a pane's search and gives the means to drive it, which are the same for both. */
const openPane = async (canvasElement: HTMLElement, pane: Pane) => {
  const element = await within(canvasElement).findByTestId(pane.testId);
  const canvas = within(element);
  await userEvent.click(await canvas.findByTestId(pane.open));
  const bar = await canvas.findByTestId('editor.search');
  const field = within(bar).getByRole('textbox', { name: 'Search' });
  await waitFor(() => expect(field).toHaveFocus());
  return {
    bar: within(bar),
    field,
    count: () => within(bar).getByTestId('editor.search.count').textContent,
    matches: () => element.querySelectorAll(pane.matches).length,
    current: () => element.querySelector(pane.current)?.textContent,
    text: () => element.querySelector<HTMLElement>(pane.text),
    isOpen: () => canvas.queryByTestId('editor.search') !== null,
  };
};

/**
 * Test, in each format:
 * 1. The toolbar's button opens the search with its field focused; typing counts the matches and selects the first.
 * 2. Enter and Shift-Enter step through the matches and round, and the field keeps the focus.
 * 3. Match case, whole words and regular expressions narrow the matches; a malformed expression is marked invalid.
 * 4. Escape closes the search, drops the highlights and focuses the text.
 */
export const Find: Story = {
  tags: ['test'],
  play: async ({ canvasElement }) => {
    for (const pane of panes) {
      const { bar, field, count, matches, current, text, isOpen } = await openPane(canvasElement, pane);
      await userEvent.type(field, 'garden');
      await waitFor(() => expect(count()).toBe('1 of 5'));
      await expect(matches()).toBe(5);
      await expect(current()).toBe('Garden');

      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(count()).toBe('2 of 5'));
      await userEvent.keyboard('{Shift>}{Enter}{Enter}{/Shift}');
      await waitFor(() => expect(count()).toBe('5 of 5'));
      await expect(field).toHaveFocus();

      await userEvent.click(bar.getByTestId('editor.search.caseSensitive'));
      await waitFor(() => expect(matches()).toBe(4));
      await userEvent.click(bar.getByTestId('editor.search.wholeWord'));
      await waitFor(() => expect(matches()).toBe(3));
      await userEvent.click(bar.getByTestId('editor.search.wholeWord'));

      await userEvent.click(bar.getByTestId('editor.search.regexp'));
      await userEvent.clear(field);
      await userEvent.type(field, 'garden(er');
      await waitFor(() => expect(count()).toBe('Invalid expression'));
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await userEvent.type(field, ')');
      await waitFor(() => expect(count()).toBe('1 of 1'));
      await expect(field).not.toHaveAttribute('aria-invalid');

      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(isOpen()).toBe(false));
      await expect(matches()).toBe(0);
      await waitFor(() => expect(text()).toHaveFocus());
    }
  },
};

/** Test: in each format, a match in a heading is marked over the full height of its text, not that of body text. */
export const Heading: Story = {
  tags: ['test'],
  play: async ({ canvasElement }) => {
    for (const pane of panes) {
      const { field, count, text } = await openPane(canvasElement, pane);
      await userEvent.type(field, 'garden');
      await waitFor(() => expect(count()).toBe('1 of 5'));
      const [heading, body] = Array.from(text()?.querySelectorAll(pane.matches) ?? [], (match) => ({
        height: match.getBoundingClientRect().height,
        fontSize: parseFloat(getComputedStyle(match).fontSize),
      }));
      await expect(heading.fontSize).toBeGreaterThan(body.fontSize);
      await expect(heading.height).toBeGreaterThan(heading.fontSize);
    }
  },
};

/**
 * Test, in each format:
 * 1. Enter in the replacement field replaces the selected match and selects the next.
 * 2. Replace all changes the rest, and keeps the marks of the text it replaces.
 */
export const Replace: Story = {
  tags: ['test'],
  play: async ({ canvasElement }) => {
    for (const pane of panes) {
      const { bar, field, count, text } = await openPane(canvasElement, pane);
      await userEvent.type(field, 'garden');
      await waitFor(() => expect(count()).toBe('1 of 5'));
      await userEvent.type(bar.getByRole('textbox', { name: 'Replace' }), 'Orchard{Enter}');
      await waitFor(() => expect(count()).toBe('1 of 4'));
      await expect(text()?.textContent).toContain('Orchard notes');
      await userEvent.click(bar.getByTestId('editor.search.replace-all'));
      await waitFor(() => expect(count()).toBe('No results'));
      await expect(text()?.textContent).toContain('Ask the Orcharder');
    }
    await expect(canvasElement.querySelector('wg-content strong')?.textContent).toBe('Orchard');
  },
};

/** Test: a document that cannot be edited is searched, and offers no replacement. */
export const ReadOnly: Story = {
  tags: ['test'],
  args: { readOnly: true },
  play: async ({ canvasElement }) => {
    for (const pane of panes) {
      const { bar, field, count } = await openPane(canvasElement, pane);
      await userEvent.type(field, 'garden');
      await waitFor(() => expect(count()).toBe('1 of 5'));
      await expect(bar.queryByRole('textbox', { name: 'Replace' })).toBeNull();
    }
  },
};
