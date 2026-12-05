//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Command, insertText } from 'wordgard/command';
import { Wordgard } from 'wordgard/editor';

import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { type ThemeMode } from '@dxos/ui-types';

import { type BasicExtensionsOptions, createBasicExtensions } from '../../extensions/index.ts';
import { useWordgard } from '../../hooks/index.ts';
import { WordgardEditor, type WordgardEditorProps } from './WordgardEditor.tsx';

const content = {
  document: [
    '<h1>A garden for words</h1>',
    '<p>Wordgard is a <strong>schema-driven</strong> rich text editor. Documents are <em>structured</em>, so ',
    'the editor only produces content the schema allows. Visit <a href="https://wordgard.net">wordgard.net</a>.</p>',
    '<h2>Lists</h2>',
    '<ul><li><p>Paragraphs, headings and quotes.</p></li><li><p>Bullet and ordered lists.</p></li></ul>',
    '<ol><li><p>Undo history.</p></li><li><p>Menus, dialogs and key bindings.</p></li></ol>',
    '<blockquote><p>The garden grows what you plant in it.</p></blockquote>',
    '<p>Inline <code>code</code>, <u>underline</u> and <s>strikethrough</s>.</p>',
  ].join(''),
  tables: [
    '<h2>Harvest</h2>',
    '<table><tr><th>Crop</th><th>Season</th><th>Yield</th></tr>',
    '<tr><td>Tomatoes</td><td>Summer</td><td>12kg</td></tr>',
    '<tr><td>Kale</td><td>Winter</td><td>4kg</td></tr></table>',
    '<p>Use the table button in the menu to insert a new table.</p>',
  ].join(''),
  code: [
    '<h2>Code blocks</h2>',
    '<pre data-language="typescript"><code>const greet = (name: string): string => {\n  // Say hello.\n  return `Hello, ${name}!`;\n};</code></pre>',
    '<pre data-language="python"><code>def greet(name):\n    """Say hello."""\n    return f"Hello, {name}!"</code></pre>',
  ].join(''),
  long: Array.from(
    { length: 30 },
    (_, index) => `<p>Paragraph ${index + 1}: the quick brown fox jumps over the lazy dog.</p>`,
  ).join(''),
};

type StoryProps = Omit<WordgardEditorProps, 'extensions'> & { options?: BasicExtensionsOptions };

const DefaultStory = ({ options, ...props }: StoryProps) => {
  const extensions = useMemo(() => createBasicExtensions(options), [options]);
  const [html, setHtml] = useState<string>();
  return (
    <div className='flex flex-col size-full overflow-hidden bg-base-surface text-fg'>
      <WordgardEditor extensions={extensions} onChange={setHtml} {...props} />
      {html && (
        <pre
          className='shrink-0 max-h-32 overflow-auto p-2 text-xs text-fg-subtle border-t border-separator whitespace-pre-wrap'
          data-testid='wordgard.html'
        >
          {html}
        </pre>
      )}
    </div>
  );
};

const meta = {
  title: 'ui/react-ui-wordgard/WordgardEditor',
  component: WordgardEditor,
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<StoryProps>;

/** Full schema with the menu bar, undo history and key binding help (Shift-Ctrl-/). */
export const Default: Story = {
  args: {
    initialValue: content.document,
    options: { menu: true, label: 'Document' },
  },
};

/** Basic schema (paragraphs, headings, strong, emphasis, links) with no menu: key bindings only. */
export const Minimal: Story = {
  args: {
    options: { schema: 'basic', placeholder: 'Start writing…' },
    autoFocus: true,
  },
};

/** Inline schema: the document is a single textblock, like a rich text input field. */
export const Inline: Story = {
  render: (args) => (
    <div className='p-4 size-full bg-base-surface text-fg'>
      <div className='border border-separator rounded-sm'>
        <DefaultStory {...args} />
      </div>
    </div>
  ),
  args: {
    options: { schema: 'inline', history: true, placeholder: 'Write a caption…' },
  },
};

/** Tables with cell selection, merging and the table menu. */
export const Tables: Story = {
  args: {
    initialValue: content.tables,
    options: { menu: true, tables: true },
  },
};

/** Code blocks with a language picker and syntax highlighting mapped onto the theme palette. */
export const Code: Story = {
  args: {
    initialValue: content.code,
    options: { menu: true, codeHighlighting: true },
  },
};

/** Smart quotes, em dashes and ellipses as you type. */
export const Typography: Story = {
  args: {
    options: { menu: true, typography: true, placeholder: 'Type "quotes", -- or ...' },
    autoFocus: true,
  },
};

/** Not editable: commands and menus are disabled. */
export const ReadOnly: Story = {
  args: {
    initialValue: content.document,
    options: { menu: true },
    readOnly: true,
  },
};

/** Fixed height with internal scrolling; the menu bar stays pinned. */
export const Scrolling: Story = {
  render: (args) => (
    <div className='p-4 size-full bg-base-surface text-fg'>
      <div className='border border-separator rounded-sm'>
        <DefaultStory {...args} />
      </div>
    </div>
  ),
  args: {
    initialValue: content.long,
    options: { menu: true },
    height: 240,
  },
};

/** Every feature at once. */
export const Kitchen: Story = {
  args: {
    initialValue: content.document + content.tables + content.code,
    options: { menu: true, tables: true, codeHighlighting: true, typography: true },
  },
};

const ThemePanel = ({ themeMode }: { themeMode: ThemeMode }) => {
  const extensions = useMemo(() => createBasicExtensions({ menu: true }), []);
  const { parentRef } = useWordgard({ initialValue: content.document, extensions, themeMode });
  return (
    <div
      className={themeMode === 'dark' ? 'dark' : undefined}
      style={themeMode === 'light' ? { colorScheme: 'light' } : undefined}
    >
      <div className='flex flex-col h-full bg-base-surface text-fg' ref={parentRef} />
    </div>
  );
};

/** Light and dark side by side, independent of the global theme (uses the hook directly). */
export const LightAndDark: Story = {
  render: () => (
    <div className='grid grid-cols-2 size-full'>
      <ThemePanel themeMode='light' />
      <ThemePanel themeMode='dark' />
    </div>
  ),
};

/**
 * Test:
 * 1. Inserting text reports the document as HTML.
 * 2. Undo (Mod-z) restores the empty document.
 */
export const EditTest: Story = {
  args: {
    options: { schema: 'basic' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const content = await canvas.findByRole('textbox');
    await userEvent.click(content);

    // Inserted through the editor: Wordgard re-renders text after each input, which invalidates `userEvent`'s simulated selection.
    const root = content.closest('wordgard-editor');
    const editor = root ? Wordgard.findFromDOM(root) : null;
    await expect(editor).not.toBeNull();
    if (editor) {
      const { head } = editor.state.selection;
      Command.dispatch(editor, insertText, { from: head, to: head, insert: 'Hello world', userEvent: 'input.type' });
    }
    await waitFor(() => expect(canvas.getByTestId('wordgard.html').textContent).toBe('<p>Hello world</p>'));

    const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${mod}>}z{/${mod}}`);
    await waitFor(() => expect(content.textContent).toBe(''));
  },
};
