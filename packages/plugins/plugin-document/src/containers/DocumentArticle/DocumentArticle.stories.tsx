//
// Copyright 2023 DXOS.org
//

import { EditorView } from '@codemirror/view';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useCallback, useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Command, insertText } from 'wordgard/command';
import { Leaf } from 'wordgard/doc';
import { Wordgard } from 'wordgard/editor';
import { bulletList, heading, orderedList } from 'wordgard/schema';
import { GardState } from 'wordgard/state';

import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Obj, Query, Ref } from '@dxos/echo';
import { Doc } from '@dxos/echo-doc';
import { useQuery, useResolveRef } from '@dxos/echo-react';
import { invariant } from '@dxos/invariant';
import { DXN, EID, EntityId } from '@dxos/keys';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import { translations as spaceTranslations } from '@dxos/plugin-space/translations';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { random } from '@dxos/random';
import { useSpaces } from '@dxos/react-client/echo';
import { useAttentionAttributes } from '@dxos/react-ui-attention';
import {
  DocumentEditor,
  ObjectLink,
  type SuggestionItem,
  SuggestionPopover,
  type SuggestionRequest,
  applySuggestion,
  automerge,
  automergeDoc,
  createBasicExtensions,
  createObjectNode,
  documentLayout,
  lineHint,
  objects as objectExtensions,
  updateDoc,
  useSuggestions,
} from '@dxos/react-ui-document';
import { translations as documentTranslations } from '@dxos/react-ui-document/translations';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import { type ValueGenerator, createObjectFactory } from '@dxos/schema/testing';
import { Organization, Person } from '@dxos/types';

import * as DocumentPlugin from '#meta';
import { translations } from '#translations';
import { Markdown, MarkdownCapabilities } from '#types';

random.seed(1);

const generator: ValueGenerator = random as any;

/** Minimal plugin that contributes an empty Extensions capability for stories. */
const MarkdownExtensionsPlugin = Plugin.define(
  Plugin.makeMeta({
    key: DXN.make('org.dxos.plugin.markdown.story.markdownExtensions'),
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

/** The document embedded inside the story's own document; the story renders the other one. */
const EMBEDDED_NOTES = 'Embedded notes';

type StoryArgs = {
  title: string;
  content: string;
  objects?: boolean;
  /** Delete the embedded notes after the document embeds them, so their embed points at nothing. */
  deleted?: boolean;
  /** Leave the document without a content binding: its Text deleted, or never present. */
  contentState?: 'deleted' | 'missing';
  /** Store the content as rich text, from this HTML, instead of as markdown. */
  richText?: string;
};

/** Block commands for `/`: the trigger and query are removed, then the current block is converted. */
const blockCommands: { id: string; label: string; icon: string; run: Command.Bound | Command }[] = [
  { id: 'heading1', label: 'Heading 1', icon: 'ph--text-h-one--regular', run: heading.button1.run },
  { id: 'heading2', label: 'Heading 2', icon: 'ph--text-h-two--regular', run: heading.button2.run },
  { id: 'bullet', label: 'Bullet list', icon: 'ph--list-bullets--regular', run: bulletList.toggleButton.run },
  { id: 'ordered', label: 'Numbered list', icon: 'ph--list-numbers--regular', run: orderedList.toggleButton.run },
];

/**
 * The rich-text variant the plugin will offer: the document's content edited with Wordgard, `/` for block commands
 * and `@` to link the space's people and organizations. Not yet wired to the plugin's surface.
 */
const RichTextStory = () => {
  const [space] = useSpaces();
  const docs = useQuery(space?.db, Query.type(Markdown.Document));
  const doc = docs.find((candidate) => candidate.name !== EMBEDDED_NOTES);
  const text = useResolveRef(doc?.content);
  const people = useQuery(space?.db, Query.type(Person.Person));
  const organizations = useQuery(space?.db, Query.type(Organization.Organization));
  const attentionAttrs = useAttentionAttributes(doc && Obj.getURI(doc));

  const getItems = useCallback(
    ({ trigger, query }: Pick<SuggestionRequest, 'trigger' | 'query'>): SuggestionItem[] => {
      const match = (label: string) => label.toLowerCase().includes(query.toLowerCase());
      if (trigger === '/') {
        return blockCommands
          .filter(({ label }) => match(label))
          .map(({ id, label, icon, run }) => ({
            id,
            label,
            icon,
            apply: (editor: Wordgard, request: SuggestionRequest) => {
              applySuggestion(editor, request, '');
              Command.dispatch(editor, run);
            },
          }));
      }

      return [...people, ...organizations]
        .map((object) => ({ object, label: Obj.getLabel(object) ?? '' }))
        .filter(({ label }) => label && match(label))
        .map(({ object, label }) => ({
          id: object.id,
          label,
          icon: Obj.instanceOf(Person.Person, object) ? 'ph--user--regular' : 'ph--buildings--regular',
          apply: (editor: Wordgard, request: SuggestionRequest) =>
            applySuggestion(editor, request, [
              createObjectNode(ObjectLink, { url: Obj.getURI(object), label }),
              Leaf.text(' '),
            ]),
        }));
    },
    [people, organizations],
  );

  const { extension, ...popoverProps } = useSuggestions({ triggers: ['/', '@'], getItems });
  const accessor = useMemo(() => text && Doc.createAccessor(text, ['content']), [text]);
  const extensions = useMemo(
    () =>
      accessor
        ? [
            createBasicExtensions(),
            documentLayout(),
            objectExtensions(),
            automerge(accessor),
            extension,
            lineHint({ getHint: () => 'Type / for blocks or @ to link a person' }),
          ]
        : [],
    [accessor, extension],
  );
  const initialValue = useMemo(() => accessor && automergeDoc(accessor), [accessor]);

  return (
    <div className='flex flex-col size-full overflow-hidden bg-base-surface' {...attentionAttrs}>
      {accessor && (
        <DocumentEditor.Root>
          <Panel.Root>
            <Panel.Header>
              <DocumentEditor.Toolbar alwaysActive classNames='dx-document' />
            </Panel.Header>
            <Panel.Body classNames='flex flex-col'>
              <DocumentEditor.View extensions={extensions} initialValue={initialValue} autoFocus />
            </Panel.Body>
          </Panel.Root>
          <SuggestionPopover {...popoverProps} />
        </DocumentEditor.Root>
      )}
    </div>
  );
};

const DefaultStory = () => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const [space] = useSpaces();
  const docs = useQuery(space?.db, Query.type(Markdown.Document));
  const doc = docs.find((candidate) => candidate.name !== EMBEDDED_NOTES);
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
  title: 'plugins/plugin-document/containers/DocumentArticle',
  render: DefaultStory,
  decorators: [
    withLayout({ layout: 'fullscreen' }),
    withPluginManager<StoryArgs>(
      ({
        args: {
          title = 'Testing',
          content = '',
          objects: showObjects = false,
          deleted = false,
          contentState,
          richText,
        },
      }) => ({
        plugins: [
          ...CorePlugins.make(),
          StorybookPlugin.make({}),
          MarkdownExtensionsPlugin(),
          ClientPlugin.make({
            types: [Markdown.Document, Text.Text, Person.Person, Organization.Organization],
            onClientInitialized: ({ client }) =>
              Effect.gen(function* () {
                const { defaultSpace } = yield* initializeIdentity(client);

                let objects: Obj.Any[] = [];
                if (showObjects) {
                  const createObjects = createObjectFactory(defaultSpace.db, generator);
                  objects = yield* Effect.promise(() =>
                    createObjects([
                      {
                        type: Organization.Organization,
                        count: 1,
                      },
                      {
                        type: Person.Person,
                        count: 1,
                      },
                    ]),
                  );

                  objects.push(
                    // A document embeds as a section preview, whose content outgrows the resize box.
                    Markdown.make({
                      name: EMBEDDED_NOTES,
                      content: Array.from({ length: 40 }, (_, line) => `Line ${line + 1} of the embedded notes.`).join(
                        '\n\n',
                      ),
                    }),
                  );

                  objects.forEach((object) => defaultSpace.db.add(object));
                  yield* Effect.promise(() => defaultSpace.db.flush());
                }

                // The content is rich before the document exists, so the story never renders it as markdown first.
                if (richText !== undefined) {
                  const text = defaultSpace.db.add(Text.make({ content: '' }));
                  const state = GardState.create({ doc: richText, config: createBasicExtensions() });
                  updateDoc(Doc.createAccessor(text, ['content']), state.doc);
                  defaultSpace.db.add(
                    Obj.make(Markdown.Document, {
                      name: title,
                      content: Ref.make(text),
                      history: { branches: [], versions: [] },
                    }),
                  );
                  yield* Effect.promise(() => defaultSpace.db.flush({ indexes: true }));
                  return;
                }

                if (contentState === 'missing') {
                  const contentUri = EID.make({ spaceId: defaultSpace.id, entityId: EntityId.random() });
                  defaultSpace.db.add(Obj.make(Markdown.Document, { name: title, content: Ref.fromURI(contentUri) }));
                  yield* Effect.promise(() => defaultSpace.db.flush({ indexes: true }));
                  return;
                }

                const doc = defaultSpace.db.add(
                  Markdown.make({
                    name: title,
                    content: [
                      `# ${title}`,
                      content,
                      objects
                        .map((object, i) => [
                          'This is object #' + (i + 1),
                          `![${Obj.getLabel(object)}|300](${Obj.getURI(object)})`,
                        ])
                        .flat()
                        .join('\n\n'),
                      'This is the end of the document.',
                    ].join('\n\n'),
                  }),
                );

                yield* Effect.promise(() => defaultSpace.db.flush({ indexes: true }));

                if (contentState === 'deleted') {
                  const text = yield* Effect.promise(() => doc.content.load());
                  defaultSpace.db.remove(text);
                  yield* Effect.promise(() => defaultSpace.db.flush({ indexes: true }));
                }

                // Removed only once the document references it, the way a user deletes an embedded object.
                if (deleted) {
                  const notes = objects.find(
                    (object) => Obj.instanceOf(Markdown.Document, object) && object.name === EMBEDDED_NOTES,
                  );
                  if (notes) {
                    defaultSpace.db.remove(notes);
                    yield* Effect.promise(() => defaultSpace.db.flush());
                  }
                }
              }),
          }),

          // Contributes the versioning-state atom consumed by useVersioning.
          SpacePlugin.make({}),
          DocumentPlugin.make(),
          PreviewPlugin.make(),
        ],
      }),
    ),
  ],
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: [...translations, ...spaceTranslations],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<StoryArgs>;

export const Default: Story = {
  args: {
    title: 'Testing',
    content: 'Hello, world!',
  },
};

/**
 * Test:
 * 1. Type `@` and part of a name: the space's people and organizations are offered; Enter links one.
 * 2. Type `/` at the start of a line: block commands are offered.
 * 3. Rest the caret on an empty line: a hint names both triggers.
 */
export const RichText: Story = {
  render: RichTextStory,
  args: {
    title: 'Rich text',
    objects: true,
    richText: [
      '<h1>Rich text</h1>',
      '<p>This document is stored as <strong>rich text</strong>: blocks and <em>marks</em>, not markdown.</p>',
      '<p>Type <code>@</code> to link someone from this space, or <code>/</code> for a block.</p>',
      '<p></p>',
    ].join(''),
  },
  parameters: {
    translations: [...translations, ...spaceTranslations, ...documentTranslations],
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    // The client and space initialize well past testing-library's default timeout.
    await waitFor(() => expect(canvasElement.querySelector('wordgard-editor')).not.toBeNull(), { timeout: 15_000 });
    const root = canvasElement.querySelector('wordgard-editor');
    const editor = root && Wordgard.findFromDOM(root);
    invariant(editor, 'Missing editor.');
    editor.focus();
    const end = editor.state.doc.length - 1;
    // Typed through the editor: synthetic key events do not reach Wordgard's input handling.
    Command.dispatch(editor, insertText, { from: end, to: end, insert: '@', userEvent: 'input.type' });
    const list = await body.findByTestId('document.suggestions', {}, { timeout: 5_000 });
    const [option] = await within(list).findAllByRole('option');
    const label = option.textContent ?? '';
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvasElement.querySelector(`wg-content [data-label="${label}"]`)).not.toBeNull());
    await expect(canvasElement.querySelector('wg-content p:last-child')?.textContent?.includes('@')).toBe(false);
  },
};

/**
 * Test (plugin-tldraw's MarkdownEmbed story covers an embedded sketch):
 * 1. Scroll the document with the wheel over the embedded notes: the document scrolls; the notes do not.
 * 2. Click the embedded notes and wheel past their end: the document does not scroll.
 * 3. With the notes attended, press Mod-B: the outer document's toolbar/formatting does not react.
 * 4. Click back into the document text: the notes lose the focus border.
 */
export const WithObjects: Story = {
  args: {
    title: 'Testing with objects',
    content: 'Here are some inline objects:',
    objects: true,
  },
};

/**
 * Test:
 * 1. The notes embed shows an error chip on a single line: no reserved height, no bare box.
 * 2. Click into the error line: the raw `![Embedded notes|300](echo://…)` source is editable.
 */
export const DeletedEmbed: Story = {
  args: {
    title: 'Testing with a deleted object',
    content: 'The notes below were deleted after being embedded:',
    objects: true,
    deleted: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The embed settles on "missing" only after the ref's load attempt, well past the default timeout.
    const chip = await canvas.findByText('Object not found', {}, { timeout: 15_000 });
    // Inline after the source, not a block standing in for it: the link text is back and editable.
    const line = chip.closest('.cm-line');
    await expect(line).not.toBeNull();
    await expect(line?.textContent).toMatch(/!\[Embedded notes\|300\]\(echo:/);
    // No placeholder pinned at the label's height around it.
    await expect(chip.closest('[style*="height"]')).toBeNull();
    // The other embeds are untouched.
    await expect(canvas.getAllByTestId('markdown.embed').length).toBeGreaterThanOrEqual(1);
  },
};

/**
 * An embed is inert until clicked, keeps key events to itself while attended, and is inert again
 * once Escape hands focus back to the editor.
 */
export const EmbedFocus: Story = {
  args: WithObjects.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The client/space initialize and the embeds resolve well past testing-library's default timeout.
    await waitFor(async () => expect(canvas.getAllByTestId('markdown.embed').length).toBeGreaterThanOrEqual(2), {
      timeout: 15_000,
    });
    // Let the load-time rebuilds (parse completion, the cards' height release) land first: a block
    // redrawn under the click would be a fresh element, and the click's focus would go with the old one.
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    // The first embed is a card preview; the gate is the same for section previews.
    const [embed] = canvas.getAllByTestId('markdown.embed');
    const surface = embed.firstElementChild;
    await expect(surface).toBeInstanceOf(HTMLElement);
    await expect(surface).toHaveAttribute('inert');

    await userEvent.click(embed);
    await waitFor(() => expect(surface).not.toHaveAttribute('inert'));
    await expect(embed).toHaveAttribute('data-w-attention-source', 'true');

    // A key pressed inside the attended embed does not reach the document (an app shortcut).
    const leaked: string[] = [];
    const onKeyDown = (event: KeyboardEvent) => leaked.push(event.key);
    document.addEventListener('keydown', onKeyDown);
    try {
      await userEvent.keyboard('b');
      await expect(leaked).toEqual([]);
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(surface).toHaveAttribute('inert'));
    } finally {
      document.removeEventListener('keydown', onKeyDown);
    }
  },
};

/** The arrows move focus from the text into an embed and back out to the line on the other side. */
export const EmbedKeyboard: Story = {
  args: WithObjects.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(async () => expect(canvas.getAllByTestId('markdown.embed').length).toBeGreaterThanOrEqual(2), {
      timeout: 15_000,
    });
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    const [embed] = canvas.getAllByTestId('markdown.embed');
    const editor = canvasElement.querySelector<HTMLElement>('.cm-editor');
    const view = editor && EditorView.findFromDOM(editor);
    invariant(view, 'Missing editor.');
    view.dispatch({ selection: { anchor: view.state.doc.toString().indexOf('This is object #1') } });
    view.focus();
    // Down to the blank line between the paragraph and the embed, then into the embed.
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    await waitFor(() => expect(document.activeElement).toBe(embed));
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(document.activeElement?.classList.contains('cm-content')).toBe(true));
    await userEvent.keyboard('{ArrowUp}');
    await waitFor(() => expect(document.activeElement).toBe(embed));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement?.classList.contains('cm-content')).toBe(true));
  },
};

/** The document's Text was deleted: a message stands in for the editor. */
export const ContentDeleted: Story = {
  args: {
    title: 'Testing with deleted content',
    content: 'Hello, world!',
    contentState: 'deleted',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByTestId('markdown.content-status', {}, { timeout: 15_000 });
    await expect(status).toHaveAttribute('data-status', 'deleted');
    await expect(canvasElement.querySelector('.cm-content')).toBeNull();
  },
};

/** The document's content ref points at a Text this device does not have. */
export const ContentMissing: Story = {
  args: {
    title: 'Testing with missing content',
    contentState: 'missing',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(
      async () => expect(canvas.getByTestId('markdown.content-status')).toHaveAttribute('data-status', 'missing'),
      { timeout: 15_000 },
    );
    await expect(canvasElement.querySelector('.cm-content')).toBeNull();
  },
};
