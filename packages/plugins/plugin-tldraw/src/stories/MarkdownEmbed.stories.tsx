//
// Copyright 2026 DXOS.org
//

import { EditorView } from '@codemirror/view';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Obj, Query } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { invariant } from '@dxos/invariant';
import { DXN } from '@dxos/keys';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Drawing from '@dxos/plugin-illustrator/Drawing';
import * as IllustratorPlugin from '@dxos/plugin-illustrator/IllustratorPlugin';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import * as MarkdownCapabilities from '@dxos/plugin-markdown/MarkdownCapabilities';
import { MarkdownPlugin } from '@dxos/plugin-markdown/testing';
import { translations as markdownTranslations } from '@dxos/plugin-markdown/translations';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import { translations as spaceTranslations } from '@dxos/plugin-space/translations';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { useAttentionAttributes } from '@dxos/react-ui-attention';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { withLayout } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';

import * as TldrawPlugin from '#meta';
import { RecordBuilder } from '#model';
import { Tldraw } from '#types';

/** Markdown's editor extensions, which the story's markdown plugin needs and nothing else contributes. */
const MarkdownExtensionsPlugin = Plugin.define(
  Plugin.makeMeta({
    key: DXN.make('org.dxos.plugin.tldraw.story.markdownExtensions'),
    name: 'Story Extensions',
  }),
).pipe(
  Plugin.addModule({
    id: 'extensions',
    provides: [MarkdownCapabilities.ExtensionProvider],
    activate: () => Effect.succeed([Capability.contribute(MarkdownCapabilities.ExtensionProvider, [])]),
  }),
  Plugin.make,
);

const SKETCH_CONTENT = new RecordBuilder()
  .rectangle({ id: 'rect', x: 0, y: 0, text: 'DXOS', color: 'blue', fill: 'solid', size: 'l' })
  .build();

const DefaultStory = () => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const [space] = useSpaces();
  const [doc] = useQuery(space?.db, Query.type(Markdown.Document));
  const id = doc && Obj.getURI(doc);
  const data = useMemo(() => ({ subject: doc, attendableId: id ?? 'story' }), [doc, id]);
  const attentionAttrs = useAttentionAttributes(id);

  UiHooks.useAsyncEffect(async () => {
    if (space) {
      await invokePromise(LayoutOperation.SwitchWorkspace, { subject: space.id });
    }
  }, [space, invokePromise]);

  return (
    <div className='contents' {...attentionAttrs}>
      <Surface.Surface type={AppSurface.Article} data={data} limit={1} />
    </div>
  );
};

const meta = {
  title: 'plugins/plugin-tldraw/stories/MarkdownEmbed',
  render: DefaultStory,
  decorators: [
    withLayout({ layout: 'fullscreen' }),
    withPluginManager(() => ({
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        MarkdownExtensionsPlugin(),
        IllustratorPlugin.make(),
        TldrawPlugin.make(),
        ClientPlugin.make({
          types: [Drawing.Canvas, Drawing.Drawing, Markdown.Document, Text.Text],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              const { defaultSpace } = yield* initializeIdentity(client);
              const sketch = defaultSpace.db.add(
                Drawing.make({
                  name: 'Test Sketch',
                  canvas: Drawing.makeCanvas({ schema: Tldraw.TLDRAW_SCHEMA, content: SKETCH_CONTENT }),
                }),
              );
              defaultSpace.db.add(
                Markdown.make({
                  name: 'Sketch embed',
                  content: [
                    '# Sketch embed',
                    'This is the sketch',
                    `![${Obj.getLabel(sketch)}|300](${Obj.getURI(sketch)})`,
                    'This is the end of the document.',
                  ].join('\n\n'),
                }),
              );
              yield* Effect.promise(() => defaultSpace.db.flush({ indexes: true }));
            }),
        }),
        SpacePlugin.make({}),
        MarkdownPlugin.make(),
        PreviewPlugin.make(),
      ],
    })),
  ],
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: [...markdownTranslations, ...spaceTranslations],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Test:
 * 1. Scroll the document with the wheel over the sketch: the document scrolls; the sketch does not pan.
 * 2. Click the sketch: its border takes the focus colour and the tldraw UI appears; the wheel now pans the sketch.
 * 3. Press Escape: the border reverts and the wheel scrolls the document again.
 */
export const Default: Story = {};

/** The arrows move focus into the sketch's embed, Enter and a click hand it to tldraw, and Escape takes it back. */
export const Keyboard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const embed = await waitFor(
      () => {
        const sketch = canvas.getAllByTestId('markdown.embed').find((embed) => embed.querySelector('.tl-container'));
        invariant(sketch, 'Missing sketch embed.');
        return sketch;
      },
      { timeout: 15_000 },
    );
    // Let the load-time rebuilds land first: a block redrawn under the keys would be a fresh element.
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    const editor = canvasElement.querySelector<HTMLElement>('.cm-editor');
    const view = editor && EditorView.findFromDOM(editor);
    invariant(view, 'Missing editor.');
    view.dispatch({ selection: { anchor: view.state.doc.toString().indexOf('This is the sketch') } });
    view.focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    const sketch = embed.querySelector<HTMLElement>('.tl-container');
    invariant(sketch, 'Missing sketch.');
    // tldraw marks itself focused (so the wheel pans the sketch) only after it would have moved DOM focus.
    await waitFor(() => expect(sketch).toHaveClass('tl-container__focused'));
    await expect(document.activeElement).toBe(embed);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(sketch.contains(document.activeElement)).toBe(true));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(embed));
    const tlCanvas = sketch.querySelector<HTMLElement>('.tl-canvas');
    invariant(tlCanvas, 'Missing sketch canvas.');
    await userEvent.click(tlCanvas);
    await waitFor(() => expect(sketch.contains(document.activeElement)).toBe(true));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(embed));
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(document.activeElement).not.toBe(embed));
  },
};
