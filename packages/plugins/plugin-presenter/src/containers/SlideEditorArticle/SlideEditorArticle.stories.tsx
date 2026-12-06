//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useEffect } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import * as ProcessManagerPlugin from '@dxos/app-framework/ProcessManagerPlugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import { Filter, Obj } from '@dxos/echo';
import { useObject, useResolveRef } from '@dxos/echo-react';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import { useQuery } from '@dxos/react-client/echo';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import { useAttentionAttributes, useViewStateActions } from '@dxos/react-ui-attention';
import { withAttention } from '@dxos/react-ui-attention/testing';
import { Editor } from '@dxos/react-ui-editor';
import { translations as editorTranslations } from '@dxos/react-ui-editor/translations';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { frontmatterLayout, gridTemplate } from '@dxos/react-ui-slides/dialect';
import * as Button from '@dxos/react-ui/Button';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { translations as reactUiTranslations } from '@dxos/react-ui/translations';
import { Text } from '@dxos/schema';

import { translations } from '#translations';
import { Presentation, SlideEditorViewState } from '#types';

import { WithSource, storySubject } from '../../testing/SourceEditor.tsx';
import { SlideEditorArticle, SlideEditorToolbars } from './SlideEditorArticle.tsx';

const TWO_COLS = [
  '---',
  'layout: two-cols',
  '---',
  '',
  '# Local-first',
  '',
  '- Data lives on the device',
  '- Sync is peer to peer',
  '',
  '::right::',
  '',
  '# Collaboration',
  '',
  '- Real-time editing',
  '- Works offline',
].join('\n');

/** Content for both columns, written before any layout is picked. */
const COLUMNS = ['# Plan', '', '- Design', '- Build', '', '::right::', '', '# Ship', '', '- Review', '- Release'].join(
  '\n',
);

const CODE = ['# Code', '', '```ts', 'const answer = 42;', '```'].join('\n');

const CLICKS = ['# Clicks', '', '<v-clicks>', '', '- one', '- two', '- three', '', '</v-clicks>'].join('\n');

/** A slide on the page the presentation keeps as `Cards`: a title over three cells. */
/** Frontmatter that is a list, not keys and values, so it cannot take a `layout:` key. */
const LISTED = ['---', '- draft', '---', '# Listed'].join('\n');

const CARDS = [
  '---',
  'layout: Cards',
  '---',
  '',
  '# Why local-first',
  '',
  '::a1::',
  '',
  '## Fast',
  '',
  '- No round trips',
  '',
  '::b1::',
  '',
  '## Private',
  '',
  '- Data stays on the device',
  '',
  '::c1::',
  '',
  '## Shared',
  '',
  '- Peers sync directly',
].join('\n');

/** Attended from the start, as a plank the user just opened. */
const ATTENDED_ID = 'story';

type DefaultStoryProps = {
  /** The index of the slide to edit; the first, a two-column slide, if absent. */
  slide?: number;
  /** The mode to open in; the mode the last story left if absent, since it is kept per user. */
  mode?: SlideEditorViewState.EditorMode;
};

const DefaultStory = ({ slide: index = 0, mode }: DefaultStoryProps) => {
  const attentionAttributes = useAttentionAttributes(ATTENDED_ID);
  const { space } = useClientStory();
  const [presentation] = useQuery(space?.db, Filter.type(Presentation.Presentation));
  const [templates] = useObject(presentation, 'templates');
  const slideObject = useResolveRef(presentation?.slides[index]);
  const content = useResolveRef(slideObject?.content);
  const slide = content && Obj.instanceOf(Text.Text, content) ? content : undefined;
  const { update } = useViewStateActions(SlideEditorViewState.aspect, SlideEditorViewState.CONTEXT);
  useEffect(() => {
    if (mode) {
      update((state) => ({ ...state, mode }));
    }
  }, [mode, update]);
  if (!slide) {
    return <Loading />;
  }

  return (
    <WithSource text={slide}>
      {/* The article's attention region, as a plank provides it: the formatting toolbar is enabled only while attended. */}
      <div
        className='contents'
        {...attentionAttributes}
        data-testid='presenter.story.article'
        data-templates={templates?.length ?? 0}
      >
        <SlideEditorArticle role='article' attendableId={ATTENDED_ID} subject={slide} />
      </div>
    </WithSource>
  );
};

/**
 * The toolbars with no editor under them, which is how they stand until the editor mounts and gives them a view;
 * beside them, the page the slide is laid out on and its markdown, so a test reads what a pick changed.
 */
const ToolbarsStory = ({ slide: index = 0 }: { slide?: number }) => {
  const { space } = useClientStory();
  const [presentation] = useQuery(space?.db, Filter.type(Presentation.Presentation));
  const slideObject = useResolveRef(presentation?.slides[index]);
  const content = useResolveRef(slideObject?.content);
  const slide = content && Obj.instanceOf(Text.Text, content) ? content : undefined;
  const [markdown] = useObject(slide, 'content');
  if (!slide) {
    return <Loading />;
  }

  return (
    <Editor.Root>
      <SlideEditorToolbars subject={slide} attendableId={ATTENDED_ID} mode='markdown' />
      <p
        data-testid='presenter.slide-editor.stored'
        data-template={frontmatterLayout(markdown ?? '') ?? ''}
        className='p-1 text-xs text-description'
      >
        {markdown}
      </p>
    </Editor.Root>
  );
};

/** The editor, with a button that renames the page the presentation keeps, as the navtree or a properties form does. */
const RenameStory = (props: DefaultStoryProps) => {
  const { space } = useClientStory();
  const [presentation] = useQuery(space?.db, Filter.type(Presentation.Presentation));
  const page = useResolveRef(presentation?.templates?.[0]);
  const handleRename = () => {
    if (page) {
      Obj.update(page, (page) => {
        page.name = 'Card deck';
      });
    }
  };

  return (
    <div className='flex flex-col size-full'>
      <Button.Root data-testid='presenter.story.rename' onClick={handleRename}>
        Rename page
      </Button.Root>
      <DefaultStory {...props} />
    </div>
  );
};

/** The editor on the second slide after the first slide's content is deleted, which leaves its slide behind. */
const DeletedFirstStory = () => {
  const { space } = useClientStory();
  const [presentation] = useQuery(space?.db, Filter.type(Presentation.Presentation));
  const first = useResolveRef(presentation?.slides[0]);
  const deleted = useResolveRef(first?.content);
  useEffect(() => {
    if (deleted) {
      space?.db.remove(deleted);
    }
  }, [deleted, space]);
  return <DefaultStory slide={1} />;
};

const meta = {
  title: 'plugins/plugin-presenter/containers/SlideEditorArticle',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withClientProvider({
      types: [Presentation.Presentation, Presentation.Slide, Presentation.Template, Text.Text, Markdown.Document],
      createIdentity: true,
      createSpace: true,
      onCreateSpace: async ({ space }) => {
        const presentation = space.db.add(
          Presentation.make({ name: 'Demo', slides: [TWO_COLS, '# Two', CLICKS, '', COLUMNS, CODE, CARDS, LISTED] }),
        );
        Presentation.link(presentation, space.db.add(Markdown.make({ name: 'Notes', content: '# Notes' })));
        // A page the presentation keeps, which the layout picker lists before the layouts.
        Presentation.addTemplate(presentation, gridTemplate({ name: 'Cards', cols: [1, 1, 1], rows: [1], title: 8 }));
        await space.db.flush({ indexes: true });
      },
    }),
    // The process manager provides the operation invoker the toolbar's navigation uses.
    withPluginManager({ plugins: [ProcessManagerPlugin.make()] }),
    // Outermost, so the plugin manager's atom registry is not replaced by the decorator's own.
    withAttention(ATTENDED_ID),
  ],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...editorTranslations, ...formTranslations, ...reactUiTranslations],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

const LOAD_TIMEOUT = { timeout: 10_000 };

/** Matches a whole editor line, since CodeMirror splits a list line into several spans. */
const editorLine = (text: string) => (_content: string, element: Element | null) =>
  !!element?.classList.contains('cm-line') && element.textContent === text;

const preview = (canvasElement: HTMLElement) =>
  within(within(canvasElement).getByTestId('presenter.slide-editor.preview'));

/** What shows each mode has been drawn. */
const MODE_SHOWN: Record<SlideEditorViewState.EditorMode, string> = {
  markdown: '.cm-editor:not(.hidden)',
  slide: '[data-testid="presenter.slide-editor.preview"]',
  template: '[data-testid="grid-editor.content"]',
};

/** Picks a mode; the mode is kept per user, so a story starts in whichever the last one left. */
const showMode = async (canvasElement: HTMLElement, mode: SlideEditorViewState.EditorMode) => {
  const canvas = within(canvasElement);
  const button = await canvas.findByTestId(`presenter.slide-toolbar.mode.${mode}`, undefined, LOAD_TIMEOUT);
  if (button.getAttribute('data-state') !== 'on') {
    await userEvent.click(button);
  }
  await waitFor(() => expect(canvasElement.querySelector(MODE_SHOWN[mode])).not.toBeNull(), LOAD_TIMEOUT);
  return mode === 'markdown' ? canvas.findByRole('textbox', undefined, LOAD_TIMEOUT) : undefined;
};

export const Default: Story = {};

/** The page the slide is laid out on, in the page editor, under the slide's tools. */
export const Template: Story = {
  args: { slide: 6, mode: 'template' },
};

/** A section whose slide was deleted is no slide to go back to, so on what is now the first slide, Previous is off. */
export const DeletedSection: Story = {
  render: DeletedFirstStory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const previous = await canvas.findByTestId('presenter.slide-toolbar.previous', undefined, LOAD_TIMEOUT);
    await waitFor(() => expect(previous).toBeDisabled());
    await expect(canvas.getByTestId('presenter.slide-toolbar.next')).toBeEnabled();
  },
};

/** Fenced code is decorated as in the markdown editor: its lines are a shaded block. */
export const CodeBlock: Story = {
  args: { slide: 5 },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    await waitFor(
      () => expect(canvasElement.querySelectorAll('.cm-codeblock-line').length).toBeGreaterThan(0),
      LOAD_TIMEOUT,
    );
  },
};

/** Typing at the end of a two-column slide's markdown adds to its right column, which the slide then shows. */
export const TypeTest: Story = {
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const editor = await showMode(canvasElement, 'markdown');
    if (!editor) {
      throw new Error('No markdown editor');
    }
    await userEvent.click(editor);
    // Enter at the end of a list item starts the next item, so only its text is typed.
    await userEvent.keyboard('{ArrowDown>20/}{End}{Enter}Comments');
    await waitFor(() => expect(editor.textContent).toContain('Comments'));
    await showMode(canvasElement, 'slide');
    const right = await waitFor(() => {
      const slot = canvasElement.querySelector('[data-testid="presenter.slide-editor.preview"] [data-slot="right"]');
      if (!slot) {
        throw new Error('Missing right column');
      }
      return slot;
    });
    await waitFor(() => expect(right.querySelector('li:last-child')?.textContent).toBe('Comments'));
    await expect(within(canvasElement).queryByRole('textbox')).toBeNull();
  },
};

/** A slide whose `layout:` names a page the presentation keeps is edited on that page, a box per region. */
export const CustomTemplate: Story = {
  args: { slide: 6 },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    await showMode(canvasElement, 'slide');
    await waitFor(
      () => expect(canvasElement.querySelectorAll('[data-testid="slide-editor.region"]')).toHaveLength(4),
      LOAD_TIMEOUT,
    );
    await expect(await preview(canvasElement).findByRole('heading', { name: 'Private' })).toBeVisible();
  },
};

/** Picking `two-cols` writes `layout:` into the slide, and the slide shows both columns' content. */
export const Layout: Story = {
  args: { slide: 4 },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    await showMode(canvasElement, 'markdown');
    await userEvent.click(await canvas.findByTestId('presenter.slide-toolbar.layout'));
    await userEvent.click(await within(document.body).findByTestId('presenter.slide-toolbar.layout.two-cols'));
    await waitFor(() => expect(canvas.getByRole('textbox').textContent).toContain('layout: two-cols'));
    await showMode(canvasElement, 'slide');
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-testid="presenter.slide-editor.preview"] [data-layout="two-cols"]'),
      ).not.toBeNull(),
    );
    const right = canvasElement.querySelector('[data-testid="presenter.slide-editor.preview"] [data-slot="right"]');
    await expect(right?.textContent).toContain('Ship');
  },
};

/**
 * The layout picker lists the pages the presentation keeps before the layouts. Picking one lays the slide out on it,
 * and picking a layout afterwards takes the slide off it; the markdown names whichever was picked in `layout:`.
 */
export const TemplatePick: Story = {
  args: { slide: 1 },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    const body = within(document.body);
    const region = (name: string) =>
      canvasElement.querySelector(`[data-testid="presenter.slide-editor.preview"] [data-region="${name}"]`);
    await showMode(canvasElement, 'slide');
    await expect(region('c1')).toBeNull();

    // 1. The page is listed, with a thumbnail that names its regions.
    await userEvent.click(await canvas.findByTestId('presenter.slide-toolbar.layout'));
    const page = await body.findByTestId('presenter.slide-toolbar.template');
    await expect(page).toHaveTextContent('Cards');
    await waitFor(() => expect(page.querySelector('[data-region="c1"]')).not.toBeNull());

    // 2. Picking it lays the slide out on the page, which the markdown names.
    await userEvent.click(page);
    await waitFor(() => expect(region('c1')).not.toBeNull(), LOAD_TIMEOUT);
    await expect((await showMode(canvasElement, 'markdown'))?.textContent).toContain('layout: cards');
    await showMode(canvasElement, 'slide');

    // 3. The page is then what the picker shows as chosen.
    await userEvent.click(await canvas.findByTestId('presenter.slide-toolbar.layout'));
    await waitFor(async () =>
      expect(await body.findByTestId('presenter.slide-toolbar.template')).toHaveAttribute('aria-selected', 'true'),
    );

    // 4. A layout takes the page's place.
    await userEvent.click(await body.findByTestId('presenter.slide-toolbar.layout.two-cols'));
    await waitFor(() => expect(region('c1')).toBeNull(), LOAD_TIMEOUT);

    // 5. The markdown names the layout, as it named the page.
    const editor = await showMode(canvasElement, 'markdown');
    await expect(editor?.textContent).toContain('layout: two-cols');
  },
};

/**
 * Until the editor mounts there is nothing to write a layout to, so a page or a layout picked then changes nothing:
 * the slide's markdown stays as it was.
 */
export const LayoutBeforeEditor: Story = {
  render: ToolbarsStory,
  args: { slide: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    const stored = await canvas.findByTestId('presenter.slide-editor.stored', undefined, LOAD_TIMEOUT);
    await waitFor(() => expect(stored).toHaveTextContent('# Two'), LOAD_TIMEOUT);

    // 1. A page is picked, and the picker closes.
    await userEvent.click(await canvas.findByTestId('presenter.slide-toolbar.layout'));
    await userEvent.click(await body.findByTestId('presenter.slide-toolbar.template'));
    await waitFor(() => expect(body.queryByTestId('presenter.slide-toolbar.template')).toBeNull());

    // 2. A layout is picked, and the picker closes.
    await userEvent.click(await canvas.findByTestId('presenter.slide-toolbar.layout'));
    await userEvent.click(await body.findByTestId('presenter.slide-toolbar.layout.two-cols'));
    await waitFor(() => expect(body.queryByTestId('presenter.slide-toolbar.layout.two-cols')).toBeNull());

    // 3. Neither was written.
    await expect(stored).toHaveAttribute('data-template', '');
    await expect(stored).not.toHaveTextContent('layout:');
  },
};

/** "Reveal on click" inserts a click group and leaves the cursor inside it. */
export const InsertClick: Story = {
  args: { slide: 3 },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    const editor = await showMode(canvasElement, 'markdown');
    if (!editor) {
      throw new Error('No markdown editor');
    }
    await userEvent.click(editor);
    await userEvent.click(await canvas.findByTestId('presenter.slide-toolbar.click'));
    // Chosen by keyboard: zag's menu does not take testing-library's synthetic pointer sequence as a selection.
    await within(document.body).findByTestId('presenter.insert-click');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    // The insert waits for the menu to close and return focus, then focuses the editor inside the group.
    await waitFor(() => expect(editor.textContent).toContain('<v-click>'));
    await waitFor(() => expect(editor).toHaveFocus());
    await userEvent.keyboard('Later');
    await waitFor(() => expect(editor.textContent).toContain('<v-click>Later</v-click>'));
  },
};

/** A slot marker is one unit: the caret steps over `::right::` in one move, and Backspace deletes it whole. */
export const AtomicMarker: Story = {
  args: { slide: 0 },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    const editor = await showMode(canvasElement, 'markdown');
    if (!editor) {
      throw new Error('No markdown editor');
    }
    // A synthetic click has no coordinates for CodeMirror to place the cursor, so it is moved by key instead.
    await userEvent.click(await canvas.findByText(editorLine('- Sync is peer to peer')));
    // To the blank line above the marker, onto the marker's start, then one step past the whole marker.
    await userEvent.keyboard('{ArrowUp>8/}{ArrowDown>8/}{Home}{ArrowRight}{ArrowRight}X');
    await waitFor(() => expect(editor.textContent).toContain('::right::X'));
    await userEvent.keyboard('{Backspace}{Backspace}');
    await waitFor(() => expect(editor.textContent).not.toContain('::right::'));
  },
};

/**
 * The editor's toolbar carries the deck's own actions: the gallery the slide came from, and the split button that
 * adds one — the same component the gallery article's toolbar uses, the caret at half the plus's width and joined
 * to it with no gap, so the two read as one control.
 */
export const DeckActions: Story = {
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    await showMode(canvasElement, 'markdown');
    const plus = canvas.getByTestId('presenter.add-slide');
    const caret = canvas.getByTestId('presenter.add-slide.layout');
    await expect(canvas.getByTestId('presenter.slide-toolbar.gallery')).toBeVisible();
    await expect(caret.getBoundingClientRect().width).toBeCloseTo(plus.getBoundingClientRect().width / 2, 0);
    await expect(caret.getBoundingClientRect().left).toBeCloseTo(plus.getBoundingClientRect().right, 0);
  },
};

/**
 * The slide is part of Composer, so its scrim is the app's own rather than the black a projected slide is
 * letterboxed in; the slide keeps its deck's background within it.
 */
export const PreviewScrim: Story = {
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    await showMode(canvasElement, 'slide');
    const panel = canvas.getByTestId('presenter.slide-editor.preview');
    const surround = await waitFor(() => {
      const element = panel.querySelector('[data-scrim-surface]');
      if (!element) {
        throw new Error('Missing scrim surface');
      }
      return element;
    }, LOAD_TIMEOUT);
    // Translucent, so the panel behind shows through: the app's scrim, not a color of the deck's.
    await expect(getComputedStyle(surround).backgroundColor).toContain('/');
    await expect(getComputedStyle(surround).backgroundColor).not.toBe('rgb(0, 0, 0)');
  },
};

/**
 * A tag is ordinary text: the caret goes inside it and its attributes are typed there. Were a tag atomic, the step
 * left from the line's end would clear the whole tag and the attribute would land in front of it.
 */
export const EditableTag: Story = {
  args: { slide: 2 },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    const editor = await showMode(canvasElement, 'markdown');
    if (!editor) {
      throw new Error('No markdown editor');
    }
    // A synthetic click has no coordinates for CodeMirror to place the cursor, so it is moved by key instead.
    await userEvent.click(await canvas.findByText(editorLine('- one')));
    // To the opening tag's line, then one step in from its end: the position its attributes are typed at.
    await userEvent.keyboard('{ArrowUp>8/}{ArrowDown>2/}{End}{ArrowLeft}');
    await userEvent.keyboard(' every="2"');
    await waitFor(() => expect(editor.textContent).toContain('<v-clicks every="2">'));
  },
};

/** Typing a `layout:` value offers the matching layouts with their names; picking one changes the slide. */
export const LayoutCompletion: Story = {
  args: { slide: 0 },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    const editor = await showMode(canvasElement, 'markdown');
    // A synthetic click has no coordinates for CodeMirror to place the cursor, so it is moved by key instead.
    await userEvent.click(await canvas.findByText(editorLine('- Sync is peer to peer')));
    // To the end of `layout: two-cols`, then replace the value.
    await userEvent.keyboard('{ArrowUp>8/}{ArrowDown}{End}{Backspace>8/}q');
    const option = await within(document.body).findByRole('option', { name: /quote/ });
    await expect(option).toHaveTextContent('Quote');
    await userEvent.click(option);
    await waitFor(() => expect(editor?.textContent).toContain('layout: quote'));
    await showMode(canvasElement, 'slide');
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-testid="presenter.slide-editor.preview"] [data-layout="quote"]'),
      ).not.toBeNull(),
    );
    // The layout has no cell for the right column, which the slide still says, after what its first cell holds.
    await expect(preview(canvasElement).getByText('Collaboration')).toBeVisible();
  },
};

/** A region marker completes to the cells of the page the presentation keeps, which the slide's `layout:` names. */
export const RegionCompletion: Story = {
  args: { slide: 6 },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    const editor = await showMode(canvasElement, 'markdown');
    // A synthetic click leaves the cursor at the start, so it is moved to the end of the slide by key.
    await userEvent.click(await canvas.findByText(editorLine('- Peers sync directly')));
    // The second Enter ends the list the first continued, so the marker starts the line after the last item.
    await userEvent.keyboard('{ArrowDown>40/}{End}{Enter}{Enter}::');
    const options = await within(document.body).findAllByRole('option');
    const names = options.map((option) => option.textContent);
    await expect(names).toEqual(expect.arrayContaining(['a1', 'b1', 'c1']));
    await expect(names).not.toContain('right');
    // The slide is left as it was.
    await userEvent.keyboard('{Escape}{Backspace>3/}');
    await waitFor(() => expect(editor?.textContent?.endsWith('- Peers sync directly')).toBe(true));
  },
};

const regionFrame = (canvasElement: HTMLElement, key: string) =>
  waitFor(() => {
    const frame = canvasElement.querySelector<HTMLElement>(`[data-testid="slide-editor.region"][data-box="${key}"]`);
    if (!frame) {
      throw new Error(`No region ${key}`);
    }
    return frame;
  }, LOAD_TIMEOUT);

/**
 * On the slide, the slide is edited by region: what is typed in a region, and regions joined, are written to the
 * markdown, and the markdown editor's own undo takes a region's edit back.
 */
export const RegionEdit: Story = {
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    await showMode(canvasElement, 'slide');
    await expect(await preview(canvasElement).findByRole('heading', { name: 'Collaboration' })).toBeVisible();

    // 1. A region opened on the slide takes what is typed, which the markdown then says.
    await userEvent.dblClick(await regionFrame(canvasElement, 'right'));
    const open = await waitFor(() => {
      const content = canvasElement.querySelector<HTMLElement>('[data-editing] .cm-content');
      if (!content) {
        throw new Error('No region is open');
      }
      return content;
    });
    open.focus();
    canvasElement.ownerDocument.execCommand('insertText', false, 'Seen. ');
    await fireEvent.keyDown(open, { key: 'Escape' });
    await waitFor(() => expect(canvasElement.querySelector('[data-editing]')).toBeNull());

    // 2. Two regions joined are one box on the slide.
    await fireEvent.click(await regionFrame(canvasElement, 'default'));
    await fireEvent.click(await regionFrame(canvasElement, 'right'), { shiftKey: true });
    await userEvent.click(await canvas.findByTestId('slide-editor.join'));
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-testid="slide-editor.region"]')).toHaveLength(1));

    // 3. The markdown says both edits, and its undo takes the join back.
    const editor = await showMode(canvasElement, 'markdown');
    if (!editor) {
      throw new Error('No markdown editor');
    }
    await expect(editor.textContent).toContain('Seen. # Collaboration');
    await expect(editor.textContent).toContain('::default+right::');
    await userEvent.click(editor);
    const modifier = /mac/i.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`);
    await waitFor(() => expect(editor.textContent).not.toContain('::default+right::'));
    await expect(editor.textContent).toContain('Seen. # Collaboration');

    // 4. Back on the slide, the two regions are boxes of their own again.
    await showMode(canvasElement, 'slide');
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-testid="slide-editor.region"]')).toHaveLength(2));
  },
};

/**
 * A layout is not changed: the first edit to a slide's layout adds a copy of its page to the presentation and names
 * the copy in the slide's `layout:`, so the slide is laid out on the edited page.
 */
export const TemplateCopyTest: Story = {
  args: { slide: 0, mode: 'template' },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    const body = within(document.body);
    const article = await canvas.findByTestId('presenter.story.article', undefined, LOAD_TIMEOUT);
    const source = await within(root).findByTestId('presenter.story.source', undefined, LOAD_TIMEOUT);
    await showMode(canvasElement, 'template');

    // 1. Opening the layout's page adds nothing, and the slide stays on the layout.
    await expect(article).toHaveAttribute('data-templates', '1');
    await expect(canvas.queryByTestId('presenter.slide-editor.template-read-only')).toBeNull();
    await expect(source.textContent).toContain('layout: two-cols');

    // 2. The first edit adds a copy, which the slide's markdown then names.
    await userEvent.click(await canvas.findByTestId('template-editor.unit'));
    await userEvent.click(await body.findByTestId('template-editor.unit.0.5'));
    await waitFor(() => expect(article).toHaveAttribute('data-templates', '2'), LOAD_TIMEOUT);
    await waitFor(() => expect(source.textContent).toContain('layout: two-columns-copy'), LOAD_TIMEOUT);

    // 3. A later edit is written to that copy, and adds no other.
    await userEvent.click(await canvas.findByTestId('template-editor.size'));
    await userEvent.click(await body.findByTestId('template-editor.size.4-3'));
    await expect(canvas.getByTestId('grid-editor.content')).toBeVisible();
    await expect(article).toHaveAttribute('data-templates', '2');

    // 4. On the slide, its content is in the copy's regions.
    await showMode(canvasElement, 'slide');
    await expect(await preview(canvasElement).findByRole('heading', { name: 'Collaboration' })).toBeVisible();
  },
};

/** A row added to the page comes with a cell across it, so the slide shows an empty box there at once. */
export const TemplateRowTest: Story = {
  args: { slide: 0, mode: 'template' },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    const body = within(document.body);
    await showMode(canvasElement, 'template');
    await waitFor(() => expect(canvas.getAllByTestId('grid-editor.cell')).toHaveLength(2), LOAD_TIMEOUT);

    // 1. A row inserted after the last gets one cell, across the columns.
    const rows = canvas.getAllByTestId('grid-editor.track.rows').filter((track) => track.dataset.role === 'main');
    await userEvent.pointer({ keys: '[MouseRight]', target: rows[rows.length - 1] });
    await userEvent.click(await body.findByTestId('grid-editor.track.insert-after'));
    await waitFor(() => expect(canvas.getAllByTestId('grid-editor.cell')).toHaveLength(3), LOAD_TIMEOUT);

    // 2. On the slide, the new cell is a box of its own.
    await showMode(canvasElement, 'slide');
    await waitFor(() => expect(canvas.getAllByTestId('slide-editor.region')).toHaveLength(3), LOAD_TIMEOUT);
  },
};

/** A page the presentation keeps is edited in place: no copy is added, and the slide still names the page. */
export const TemplateKeptTest: Story = {
  args: { slide: 6, mode: 'template' },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    const body = within(document.body);
    const article = await canvas.findByTestId('presenter.story.article', undefined, LOAD_TIMEOUT);
    const source = await within(root).findByTestId('presenter.story.source', undefined, LOAD_TIMEOUT);
    await showMode(canvasElement, 'template');

    await userEvent.click(await canvas.findByTestId('template-editor.unit'));
    await userEvent.click(await body.findByTestId('template-editor.unit.0.5'));
    // The edit is written to the page: reopened, the unit menu shows it chosen.
    await userEvent.click(await canvas.findByTestId('template-editor.unit'));
    await waitFor(
      async () => expect(await body.findByTestId('template-editor.unit.0.5')).toHaveAttribute('aria-checked', 'true'),
      LOAD_TIMEOUT,
    );
    await userEvent.keyboard('{Escape}');
    await expect(article).toHaveAttribute('data-templates', '1');
    await expect(source.textContent).toContain('layout: Cards');
  },
};

/** A slide whose frontmatter cannot name a copy shows its layout read-only, and says what to fix. */
export const TemplateReadOnlyTest: Story = {
  args: { slide: 7, mode: 'template' },
  play: async ({ canvasElement: root }) => {
    const canvasElement = await storySubject(root);
    const canvas = within(canvasElement);
    const article = await canvas.findByTestId('presenter.story.article', undefined, LOAD_TIMEOUT);
    await showMode(canvasElement, 'template');

    await expect(
      await canvas.findByTestId('presenter.slide-editor.template-read-only', undefined, LOAD_TIMEOUT),
    ).toHaveTextContent('frontmatter');
    await expect(article).toHaveAttribute('data-templates', '1');
  },
};

/** A page renamed from outside the editor keeps its slides: their `layout:` follows the page's new name. */
export const TemplateRenameTest: Story = {
  render: RenameStory,
  args: { slide: 6 },
  play: async ({ canvasElement: root }) => {
    await storySubject(root);
    const source = await within(root).findByTestId('presenter.story.source', undefined, LOAD_TIMEOUT);
    await expect(source.textContent).toContain('layout: Cards');

    await userEvent.click(await within(root).findByTestId('presenter.story.rename'));
    await waitFor(() => expect(source.textContent).toContain('layout: card-deck'), LOAD_TIMEOUT);
  },
};
