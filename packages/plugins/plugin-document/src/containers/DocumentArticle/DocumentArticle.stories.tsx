//
// Copyright 2023 DXOS.org
//

import { EditorView } from '@codemirror/view';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useMemo } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';
import { Command, insertText } from 'wordgard/command';
import { Wordgard } from 'wordgard/editor';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { Obj, Query, Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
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
import { translations as documentTranslations } from '@dxos/react-ui-document/translations';
import { ObjectProperties } from '@dxos/react-ui-form';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import { withLayout } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import { type ValueGenerator, createObjectFactory } from '@dxos/schema/testing';
import { Organization, Person } from '@dxos/types';

import * as DocumentPlugin from '#meta';
import { translations } from '#translations';
import { Markdown, MarkdownCapabilities, MarkdownContent, MarkdownOperation } from '#types';

random.seed(1);

const generator: ValueGenerator = random as any;

/** A right-click action for the stories, as another plugin would contribute one. */
const Uppercase = Operation.make({
  meta: { key: DXN.make('com.example.operation.story.convertCase'), name: 'Uppercase' },
  input: MarkdownOperation.EditorContextInput,
  output: MarkdownOperation.EditorContextOutput,
});

const STORY_GROUP = { id: 'story', label: 'Story' };

/** Minimal plugin that contributes an empty Extensions capability and a right-click action for stories. */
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
  Plugin.addModule({
    id: 'context-menu',
    provides: [MarkdownCapabilities.ContextMenuExtension, Capabilities.OperationHandler],
    activate: () =>
      Effect.succeed([
        Capability.contribute(MarkdownCapabilities.ContextMenuExtension, {
          id: 'story.uppercase',
          label: 'Uppercase',
          icon: 'ph--text-aa--regular',
          group: STORY_GROUP,
          operation: Uppercase,
        }),
        Capability.contribute(
          Capabilities.OperationHandler,
          OperationHandlerSet.make(
            Uppercase.pipe(Operation.withHandler(({ text }) => Effect.succeed({ replace: text.toUpperCase() }))),
          ),
        ),
      ]),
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
  /** Make a rich text document, its body converted from this markdown. */
  richText?: string;
  /** Full names of people to add to the space. */
  people?: string[];
  /** Names of organizations to add to the space. */
  organizations?: string[];
  /** Show the document's properties beside it. */
  properties?: boolean;
};

const DefaultStory = ({ properties }: StoryArgs) => {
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

  const article = <Surface.Surface type={AppSurface.Article} data={data} limit={1} />;
  return (
    <div className='contents' {...attentionAttrs}>
      {properties ? (
        <Layout.Grid cols={['fill', '20rem']} classNames='dx-fill'>
          {article}
          {doc && (
            <ObjectProperties object={doc}>
              <Surface.Surface type={AppSurface.ObjectProperties} data={{ subject: doc }} />
            </ObjectProperties>
          )}
        </Layout.Grid>
      ) : (
        article
      )}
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
          people = [],
          organizations = [],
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

                people.forEach((fullName) => defaultSpace.db.add(Obj.make(Person.Person, { fullName })));
                organizations.forEach((name) => defaultSpace.db.add(Obj.make(Organization.Organization, { name })));

                // Made as the create dialog makes a rich document, then given its body as an import would.
                if (richText !== undefined) {
                  const doc = defaultSpace.db.add(Markdown.make({ name: title, format: 'richtext' }));
                  const text = yield* Effect.promise(() => doc.content.load());
                  MarkdownContent.initRichText(text, richText);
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
    translations: [...translations, ...spaceTranslations, ...documentTranslations],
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
  args: {
    title: 'Rich text',
    objects: true,
    richText: [
      '# Rich text',
      'This document is stored as **rich text**: blocks and _marks_, not markdown.',
      'Type `@` to link someone from this space, or `/` for a block.',
    ].join('\n\n'),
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
    Command.dispatch(editor, insertText, { from: end, to: end, insert: ' @', userEvent: 'input.type' });
    const list = await body.findByTestId('document.suggestions', {}, { timeout: 5_000 });
    // The person, organization and notes come from separate queries, and a late one reorders the list under Enter.
    await waitFor(() => expect(within(list).getAllByRole('option')).toHaveLength(3), { timeout: 5_000 });
    const [option] = within(list).getAllByRole('option');
    const label = option.textContent ?? '';
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvasElement.querySelector(`wg-content [data-label="${label}"]`)).not.toBeNull());
    // Only the paragraph's own code `@` is left: the typed trigger was replaced by the link.
    await expect(canvasElement.querySelector('wg-content p:last-child')?.textContent?.split('@').length).toBe(2);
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

/** Prose with misspellings and mentions of the space's people and organizations, for the proofing stories. */
const PROOFING_TEXT = [
  'We will recieve the contract from Alice Smith on Tuesday.',
  'The team at Acme Corp definately wants a seperate review; `cnst` in code is not checked.',
  'Already linked: [Alice Smith](echo:///none).',
];

/** Waits for the proofing pass to underline what it finds. */
const expectProofing = async (canvasElement: HTMLElement) => {
  // The client, the space and the spelling worker start well past testing-library's default timeout.
  await waitFor(
    () => expect(canvasElement.querySelectorAll('.dx-proofing-spelling').length).toBeGreaterThanOrEqual(3),
    { timeout: 20_000 },
  );
  const words = Array.from(canvasElement.querySelectorAll('.dx-proofing-spelling'), (mark) => mark.textContent);
  await expect(words).toEqual(expect.arrayContaining(['recieve', 'definately', 'seperate']));
  await expect(words).not.toContain('cnst');
  const links = Array.from(canvasElement.querySelectorAll('.dx-proofing-link'), (mark) => mark.textContent);
  await expect(links).toEqual(['Alice Smith', 'Acme Corp']);
};

/**
 * Test:
 * 1. Misspellings get a wavy underline; mentions of the space's person and organization a dotted one.
 * 2. Click inside "recieve": suggestions are offered; picking "receive" fixes the word.
 * 3. Click inside "Alice Smith": "Link to Alice Smith" turns the mention into an object link.
 * 4. "Ignore" removes the underline for the rest of the session.
 */
export const Proofing: Story = {
  args: {
    title: 'Proofing',
    content: PROOFING_TEXT.join('\n\n'),
    people: ['Alice Smith'],
    organizations: ['Acme Corp'],
  },
  play: async ({ canvasElement }) => {
    await expectProofing(canvasElement);
  },
};

/** The same proofing pass over a rich text document. */
export const ProofingRichText: Story = {
  args: {
    title: 'Proofing rich text',
    richText: ['# Proofing rich text', ...PROOFING_TEXT].join('\n\n'),
    people: ['Alice Smith'],
    organizations: ['Acme Corp'],
  },
  play: async ({ canvasElement }) => {
    await expectProofing(canvasElement);
  },
};

const expectSwitches = async (canvasElement: HTMLElement) => {
  await expectProofing(canvasElement);
  const canvas = within(canvasElement);
  const editor = canvasElement.querySelector('.cm-editor, wordgard-editor');
  const spelling = await canvas.findByLabelText('Check spelling');
  const grammar = await canvas.findByLabelText('Check grammar');
  const marks = () => canvasElement.querySelectorAll('.dx-proofing-spelling').length;

  // Unset, the switches show the settings: spelling on, grammar off.
  await expect(spelling).toBeChecked();
  await expect(grammar).not.toBeChecked();

  // Spelling goes; the mentions that can be linked, and the grammar switch, stay as they were.
  await userEvent.click(spelling);
  await waitFor(() => expect(marks()).toBe(0));
  await expect(canvasElement.querySelectorAll('.dx-proofing-link').length).toBe(2);
  await expect(grammar).not.toBeChecked();

  await userEvent.click(grammar);
  await waitFor(() => expect(grammar).toBeChecked());
  await expect(spelling).not.toBeChecked();

  await userEvent.click(spelling);
  await waitFor(() => expect(marks()).toBeGreaterThanOrEqual(3));
  await expect(canvasElement.querySelector('.cm-editor, wordgard-editor')).toBe(editor);
};

/** The document's own spelling and grammar switches, beside it as the Properties companion shows them. */
export const Checks: Story = {
  args: {
    title: 'Checks',
    content: PROOFING_TEXT.join('\n\n'),
    people: ['Alice Smith'],
    organizations: ['Acme Corp'],
    properties: true,
  },
  play: async ({ canvasElement }) => {
    await expectSwitches(canvasElement);
  },
};

/** The same switches on a rich text document. */
export const ChecksRichText: Story = {
  args: {
    title: 'Checks rich text',
    richText: ['# Checks rich text', ...PROOFING_TEXT].join('\n\n'),
    people: ['Alice Smith'],
    organizations: ['Acme Corp'],
    properties: true,
  },
  play: async ({ canvasElement }) => {
    await expectSwitches(canvasElement);
  },
};

/** Right-clicks the middle of the first occurrence of `word` in the editor, whether or not it is underlined. */
const rightClick = async (canvasElement: HTMLElement, word: string) => {
  const root = canvasElement.querySelector('.cm-content, wordgard-editor');
  const walker = canvasElement.ownerDocument.createTreeWalker(root ?? canvasElement, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const index = node.textContent?.indexOf(word) ?? -1;
    if (index >= 0 && node.parentElement) {
      const range = canvasElement.ownerDocument.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + word.length);
      const rect = range.getBoundingClientRect();
      void fireEvent.contextMenu(node.parentElement, {
        button: 2,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
      });
      const body = within(canvasElement.ownerDocument.body);
      await waitFor(() => expect(body.getByTestId('document.menu')).toBeVisible());
      return body;
    }
  }

  throw new Error(`no text reads ${word}`);
};

/** Chooses a row of the open menu from the keyboard, as a pointer's row is the one it highlights. */
const choose = async (body: ReturnType<typeof within>, name: string) => {
  const menu: HTMLElement = body.getByTestId('document.menu');
  await waitFor(() => expect(menu.contains(menu.ownerDocument.activeElement)).toBe(true));
  const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([data-disabled])'));
  const index = items.findIndex((item) => item.textContent?.trim() === name);
  await expect(index).toBeGreaterThanOrEqual(0);
  await userEvent.keyboard('{Home}');
  for (let step = 0; step < index; step++) {
    await userEvent.keyboard('{ArrowDown}');
  }
  await waitFor(() => expect(items[index]).toHaveAttribute('data-highlighted'));
  await userEvent.keyboard('{Enter}');
};

/** The labels of the open menu's rows. */
const menuItems = (canvasElement: HTMLElement) =>
  Array.from(canvasElement.ownerDocument.querySelectorAll('[role="menuitem"]'), (item) => item.textContent?.trim());

const expectContextMenu = async (canvasElement: HTMLElement) => {
  await expectProofing(canvasElement);
  const spelling = () =>
    Array.from(canvasElement.querySelectorAll('.dx-proofing-spelling'), (mark) => mark.textContent);

  // A misspelling: its fixes and Ignore, then the clipboard and the contributed action.
  let body = await rightClick(canvasElement, 'seperate');
  await waitFor(() =>
    expect(menuItems(canvasElement)).toEqual(
      expect.arrayContaining(['separate', 'Ignore', 'Cut', 'Copy', 'Uppercase']),
    ),
  );
  await choose(body, 'Ignore');
  await waitFor(() => expect(spelling()).not.toContain('seperate'));

  // An ignored word offers to underline it again; the menu is opened on the plain text now.
  body = await rightClick(canvasElement, 'seperate');
  await waitFor(() => expect(menuItems(canvasElement)).toContain('Stop ignoring'));
  await choose(body, 'Stop ignoring');
  await waitFor(() => expect(spelling()).toContain('seperate'));

  // A contributed action replaces the word it was opened on.
  body = await rightClick(canvasElement, 'recieve');
  await choose(body, 'Uppercase');
  await waitFor(() => expect(canvasElement.textContent).toContain('RECIEVE'));

  // The keyboard opens the same menu at the caret, which Uppercase just left after the word.
  await waitFor(() => expect(canvasElement.ownerDocument.querySelector('[data-testid="document.menu"]')).toBeNull());
  await userEvent.keyboard('{Control>}.{/Control}');
  await waitFor(() => expect(menuItems(canvasElement)).toEqual(expect.arrayContaining(['Cut', 'Copy', 'Uppercase'])));
};

/**
 * Test:
 * 1. Right-click "seperate": its suggestions and Ignore, then Cut, Copy and the story's contributed Uppercase.
 * 2. Ignore it, right-click it again: "Stop ignoring" brings the underline back.
 * 3. Right-click "recieve" and choose Uppercase: the contributed operation's result replaces the word.
 * 4. Ctrl+. (or Shift+F10, or the menu key) opens the menu at the caret.
 * 5. Shift+right-click opens the browser's own menu.
 */
export const ContextMenu: Story = {
  args: {
    title: 'Context menu',
    content: PROOFING_TEXT.join('\n\n'),
    people: ['Alice Smith'],
    organizations: ['Acme Corp'],
  },
  play: async ({ canvasElement }) => {
    await expectContextMenu(canvasElement);
  },
};

/** The same right-click menu in a rich text document. */
export const ContextMenuRichText: Story = {
  args: {
    title: 'Context menu rich text',
    richText: ['# Context menu rich text', ...PROOFING_TEXT].join('\n\n'),
    people: ['Alice Smith'],
    organizations: ['Acme Corp'],
  },
  play: async ({ canvasElement }) => {
    await expectContextMenu(canvasElement);
  },
};

const SELECTION_TEXT = 'Select some of these words to see what can be done with them.';

/** Selects `words` in the open editor, whichever kind it is, as a drag over them would. */
const selectWords = async (canvasElement: HTMLElement, words: string) => {
  // The client and space initialize well past testing-library's default timeout.
  await waitFor(() => expect(canvasElement.textContent).toContain(SELECTION_TEXT), { timeout: 15_000 });
  const root = canvasElement.querySelector('wordgard-editor');
  const editor = root && Wordgard.findFromDOM(root);
  if (editor) {
    const paragraph = Array.from(root.querySelectorAll<HTMLElement>('wg-content p')).find((element) =>
      element.textContent?.includes(words),
    );
    invariant(paragraph, 'Missing words.');
    const start = editor.posAtDOM(paragraph, 0) + (paragraph.textContent?.indexOf(words) ?? 0);
    editor.focus();
    editor.dispatch({ selection: { anchor: start, head: start + words.length } });
    return;
  }

  const content = canvasElement.querySelector<HTMLElement>('.cm-content');
  const view = content && EditorView.findFromDOM(content);
  invariant(view, 'Missing editor.');
  const start = view.state.doc.toString().indexOf(words);
  view.focus();
  view.dispatch({ selection: { anchor: start, head: start + words.length } });
};

const expectSelectionToolbar = async (canvasElement: HTMLElement, prefix: 'editor' | 'document') => {
  const body = within(canvasElement.ownerDocument.body);
  await selectWords(canvasElement, 'these words');
  const toolbar = await body.findByTestId(`${prefix}.selection-toolbar`);
  await waitFor(() => expect(toolbar).toBeVisible());
  // No plugin adds comments here, so there is no comment to offer.
  await expect(within(toolbar).queryByTestId(`${prefix}.toolbar.comment`)).toBeNull();
  await userEvent.click(within(toolbar).getByTestId(`${prefix}.toolbar.strong`));
  const bold = () =>
    Array.from(canvasElement.querySelectorAll('.cm-content .font-bold, wg-content strong'), (item) => item.textContent);
  await waitFor(() => expect(bold()).toContain('these words'));
  await expect(toolbar).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(body.queryByTestId(`${prefix}.selection-toolbar`)).toBeNull());
};

/**
 * Test:
 * 1. Select words: a toolbar appears beside them, with Bold, Italic and Link (and Add comment where comments are on).
 * 2. Bold applies to the words, and the toolbar stays.
 * 3. Escape closes it.
 */
export const SelectionToolbar: Story = {
  args: {
    title: 'Selection toolbar',
    content: SELECTION_TEXT,
  },
  play: async ({ canvasElement }) => {
    await expectSelectionToolbar(canvasElement, 'editor');
  },
};

/** The same toolbar in a rich text document. */
export const SelectionToolbarRichText: Story = {
  args: {
    title: 'Selection toolbar rich text',
    richText: ['# Selection toolbar rich text', SELECTION_TEXT].join('\n\n'),
  },
  play: async ({ canvasElement }) => {
    await expectSelectionToolbar(canvasElement, 'document');
  },
};

const SEARCH_CONTENT = ['Water the garden at dusk.', 'The **garden** rests in winter.'].join('\n\n');

const expectSearch = async (canvasElement: HTMLElement, prefix: 'editor' | 'document') => {
  // The client and space initialize well past testing-library's default timeout.
  await waitFor(() => expect(canvasElement.textContent).toContain('Water the garden'), { timeout: 15_000 });
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByTestId(`${prefix}.toolbar.search`));
  const bar = within(await canvas.findByTestId('editor.search'));
  await userEvent.type(bar.getByRole('textbox', { name: 'Search' }), 'garden');
  await waitFor(() => expect(bar.getByTestId('editor.search.count')).toHaveTextContent('1 of 2'));
  // The match is selected, but the selection's own toolbar waits for the text to have the focus.
  await expect(within(canvasElement.ownerDocument.body).queryByTestId(`${prefix}.selection-toolbar`)).toBeNull();
  await userEvent.type(bar.getByRole('textbox', { name: 'Replace' }), 'orchard');
  await userEvent.click(bar.getByTestId('editor.search.replace-all'));
  await waitFor(() => expect(canvasElement.textContent).toContain('The orchard rests'));
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(canvas.queryByTestId('editor.search')).toBeNull());
};

/**
 * Test:
 * 1. The toolbar's magnifying glass opens a search bar under the text; typing selects the first match and counts them.
 * 2. Replace all changes each match in the document, and Escape closes the bar.
 */
export const Search: Story = {
  args: {
    title: 'Search',
    content: SEARCH_CONTENT,
  },
  play: async ({ canvasElement }) => {
    await expectSearch(canvasElement, 'editor');
  },
};

/** The same search in a rich text document. */
export const SearchRichText: Story = {
  args: {
    title: 'Search rich text',
    richText: SEARCH_CONTENT,
  },
  play: async ({ canvasElement }) => {
    await expectSearch(canvasElement, 'document');
  },
};
