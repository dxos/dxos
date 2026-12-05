//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { type PropsWithChildren, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Wordgard } from 'wordgard/editor';

import { EditorPreviewProvider, useEditorPreview } from '@dxos/react-ui-editor';
import { translations as editorTranslations } from '@dxos/react-ui-editor/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { SyntaxHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Card from '@dxos/react-ui/Card';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Popover from '@dxos/react-ui/Popover';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { type PreviewLinkRef, type PreviewLinkTarget } from '@dxos/ui-types';

import { translations } from '#translations';

import { type ObjectEmbedProps, createBasicExtensions, objects } from '../../extensions/index.ts';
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

/** The preview card a `dx-anchor` chip opens (in Composer, the preview plugin's card). */
const PreviewCard = () => {
  const { target } = useEditorPreview('PreviewCard');
  if (!target) {
    return null;
  }
  return (
    <Popover.Content
      data-testid='preview-card'
      classNames={[
        'origin-(--transform-origin)',
        'data-[state=open]:animate-popover-in',
        'data-[state=closed]:animate-popover-out',
      ]}
    >
      <Popover.Body>
        <Card.Root border={false} classNames='dx-card-popover'>
          <Card.Header>
            <Layout.Block>
              <Icon.Icon icon='ph--file-text--regular' />
            </Layout.Block>
            <Card.Title>{target.label}</Card.Title>
            <Popover.CloseTrigger asChild>
              <Card.Action system='close' />
            </Popover.CloseTrigger>
          </Card.Header>
          <Card.Row>
            <Card.Text variant='muted'>{target.label}</Card.Text>
          </Card.Row>
        </Card.Root>
      </Popover.Body>
    </Popover.Content>
  );
};

const handleLookup = async ({ label }: PreviewLinkRef): Promise<PreviewLinkTarget> => ({ label });

const PreviewWrapper = ({ children }: PropsWithChildren) => (
  <EditorPreviewProvider onLookup={handleLookup}>
    {children}
    <PreviewCard />
  </EditorPreviewProvider>
);

/** Stands in for the object's surface (in Composer, `Surface` with the object as its subject). */
const EmbedCard = ({ eid, label }: ObjectEmbedProps) => (
  <Card.Root data-testid='wordgard.embed'>
    <Card.Header>
      <Layout.Block>
        <Icon.Icon icon='ph--arrow-square-up--regular' />
      </Layout.Block>
      <Card.Title>{label}</Card.Title>
    </Card.Header>
    <Card.Row>
      <Card.Text variant='muted'>{eid}</Card.Text>
    </Card.Row>
  </Card.Root>
);

const DefaultStory = () => {
  const extensions = useMemo(() => [createBasicExtensions(), objects({ embed: EmbedCard })], []);
  const [controller, setController] = useState<WordgardEditorController | null>(null);
  const [html, setHtml] = useState<string>();
  return (
    <PreviewWrapper>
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
        <div className='flex flex-col overflow-hidden' data-testid='wordgard.html'>
          <SyntaxHighlighter language='html' classNames='text-xs' fallback=''>
            {formatHtml(html ?? controller?.getHtml() ?? '')}
          </SyntaxHighlighter>
        </div>
      </div>
    </PreviewWrapper>
  );
};

const meta = {
  title: 'ui/react-ui-wordgard/Objects',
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
    await expect(await canvas.findByTestId('wordgard.embed')).toHaveTextContent('ECHO');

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
