//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Wordgard } from 'wordgard/editor';

import { PreviewBlockCard, PreviewProvider } from '@dxos/react-ui-editor/testing';
import { translations as editorTranslations } from '@dxos/react-ui-editor/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { SyntaxHighlighter } from '@dxos/react-ui-syntax-highlighter';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { createBasicExtensions, objects } from '../../extensions/index.ts';
import { formatHtml } from './testing.ts';
import { WordgardEditor, type WordgardEditorController } from './WordgardEditor.tsx';

const content = [
  '<h1>Objects</h1>',
  '<p>This project is part of the ',
  '<a href="echo:///dxos" data-object="link" data-label="DXOS"></a> SDK. ',
  'It consists of <a href="echo:///echo" data-object="link" data-label="ECHO"></a>, ',
  '<a href="echo:///halo" data-object="link" data-label="HALO"></a> and ',
  '<a href="echo:///mesh" data-object="link" data-label="MESH"></a>.</p>',
  '<div data-embed="echo:///echo" data-label="ECHO"></div>',
  '<p>Select text and use the link button with an <code>echo:///…</code> URL to link an object.</p>',
].join('');

const DefaultStory = () => {
  const extensions = useMemo(() => [createBasicExtensions(), objects({ embed: PreviewBlockCard })], []);
  const [controller, setController] = useState<WordgardEditorController | null>(null);
  const [html, setHtml] = useState<string>();
  return (
    <PreviewProvider>
      <div className='grid grid-cols-2 size-full overflow-hidden bg-base-surface text-fg'>
        <WordgardEditor.Root>
          <div className='flex flex-col overflow-hidden border-e border-separator'>
            <WordgardEditor.Toolbar alwaysActive classNames='border-b border-separator' />
            <WordgardEditor.View
              initialValue={content}
              extensions={extensions}
              onChange={setHtml}
              ref={(controller) => {
                setController(controller);
                setHtml((html) => html ?? controller?.getHtml());
              }}
            />
          </div>
        </WordgardEditor.Root>
        <div className='grid grid-rows-[minmax(0,1fr)] overflow-hidden' data-testid='wordgard.html'>
          <SyntaxHighlighter language='html' classNames='text-xs' fallback=''>
            {formatHtml(html ?? controller?.getHtml() ?? '')}
          </SyntaxHighlighter>
        </div>
      </div>
    </PreviewProvider>
  );
};

const meta = {
  title: 'ui/react-ui-document/Objects',
  render: DefaultStory,
  decorators: [withTheme(), withRegistry, withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...menuTranslations, ...editorTranslations],
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Object links drawn as `dx-anchor` chips (hover one for its preview card) and an embedded object.
 *
 * Test:
 * 1. Object links are chips with their labels; the embed is drawn by the host's component.
 * 2. Saving the link popover with an object URL turns the selection into a chip.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(canvasElement.querySelectorAll('wg-content dx-anchor')).toHaveLength(4));
    await expect(canvasElement.querySelector('wg-content dx-anchor')).toHaveTextContent('DXOS');
    await expect(await canvas.findByTestId('preview-block-card')).toHaveTextContent('ECHO');

    const root = canvasElement.querySelector('wordgard-editor');
    const editor = root ? Wordgard.findFromDOM(root) : null;
    await expect(editor).not.toBeNull();
    if (!editor) {
      return;
    }
    // Select "SDK" (the last word before the full stop in the first paragraph) and link it to an object.
    const last = [...canvasElement.querySelectorAll('wg-content dx-anchor')][0];
    const from = editor.posAtDOM(last) + 2;
    editor.dispatch({ selection: { anchor: from, head: from + 3 } });
    await userEvent.click(await canvas.findByTestId('wordgard.toolbar.link'));
    await userEvent.type(await body.findByLabelText('URL'), 'echo:///sdk');
    await userEvent.click(body.getByTestId('save-button'));
    await waitFor(() => expect(canvasElement.querySelectorAll('wg-content dx-anchor')).toHaveLength(5));
    await expect(canvas.getByTestId('wordgard.html')).toHaveTextContent('href="echo:///sdk"');
  },
};
