//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useLayoutEffect, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { translations as editorTranslations } from '@dxos/react-ui-editor/translations';
import { addGridCell, setGridCellProperties } from '@dxos/react-ui-grid-layout';
import { translations as gridLayoutTranslations } from '@dxos/react-ui-grid-layout/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Panel from '@dxos/react-ui/Panel';
import * as Splitter from '@dxos/react-ui/Splitter';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { type Template, makeTemplate } from '../../template/index.ts';
import { SlideSourceEditor, useSplit } from '../../testing/TestContainer.tsx';
import { SlideFrame } from '../canvas.tsx';
import { MarkdownSlide } from '../MarkdownSlide/index.ts';
import { CANVAS } from '../MarkdownSlide/theme.ts';
import { SlideEditor } from './index.ts';

type StoryProps = {
  /** The slide's markdown the story starts from. */
  content: string;
  /** The page it is laid out on, which the editor reads and never writes; without one, the slide's own `layout:`. */
  template?: Template;
};

/** The slide in the editor, beside the same slide as a presentation draws it and the markdown the editor writes. */
const DefaultStory = ({ content, template }: StoryProps) => {
  const split = useSplit();
  const [value, setValue] = useState(content);
  useLayoutEffect(() => setValue(content), [content]);

  return (
    <Splitter.Root {...split} orientation='horizontal' resizable classNames='size-full'>
      <Splitter.Panel position='start'>
        <SlideEditor.Root value={value} template={template} onChange={setValue}>
          <Panel.Root>
            <Panel.Header>
              <SlideEditor.Toolbar />
            </Panel.Header>
            <Panel.Body>
              <SlideEditor.Content />
            </Panel.Body>
            <Panel.Footer>
              <SlideEditor.Image classNames='p-1' />
            </Panel.Footer>
          </Panel.Root>
        </SlideEditor.Root>
      </Splitter.Panel>
      <Splitter.ResizeTrigger aria-label='Resize' />
      <Splitter.Panel position='end'>
        <div className='flex flex-col size-full min-h-0'>
          <div data-testid='slide-editor.story.presented' className='flex shrink-0 aspect-video'>
            <SlideFrame>
              <MarkdownSlide content={value} template={template} />
            </SlideFrame>
          </div>
          {/* The value as written, for a test to read whole: the editor draws only the lines in view. */}
          <div
            data-testid='slide-editor.story.markdown'
            data-value={value}
            className='flex flex-col dx-grow border-t border-separator'
          >
            <SlideSourceEditor value={value} template={template} onChange={setValue} />
          </div>
        </div>
      </Splitter.Panel>
    </Splitter.Root>
  );
};

/** A header over three columns, over a footer, between gutters: `10rem 1fr 1fr 1fr 10rem` by `15rem 1fr 1fr 8rem`. */
const PAGE = setGridCellProperties(
  [
    { name: 'title', col: 1, row: 0, colSpan: 3, rowSpan: 1 },
    { name: 'left', col: 1, row: 1, colSpan: 1, rowSpan: 2 },
    { name: 'middle', col: 2, row: 1, colSpan: 1, rowSpan: 2 },
    { name: 'right', col: 3, row: 1, colSpan: 1, rowSpan: 2 },
    { name: 'footer', col: 1, row: 3, colSpan: 3, rowSpan: 1 },
  ].reduce(
    (template, { name, ...placement }) => addGridCell(template, placement, name).grid,
    makeTemplate({ name: 'three-columns' }),
  ),
  ['cell-1'],
  { align: 'end' },
);

/**
 * The same page with one cell under the title in place of the three columns, and in that cell a grid of its own:
 * two columns with a gutter between them, and two rows.
 */
const NESTED_PAGE: Template = {
  ...makeTemplate({ name: 'cards' }),
  cells: [
    { id: 'title', col: 1, row: 0, colSpan: 3, rowSpan: 1, align: 'end' },
    {
      id: 'cards',
      col: 1,
      row: 1,
      colSpan: 3,
      rowSpan: 2,
      grid: {
        cols: [
          { unit: 'fr', value: 1 },
          { unit: 'rem', value: 4, role: 'gutter' },
          { unit: 'fr', value: 1 },
        ],
        rows: [
          { unit: 'fr', value: 1 },
          { unit: 'fr', value: 1 },
        ],
        cells: [
          { id: 'one', col: 0, row: 0, colSpan: 1, rowSpan: 1 },
          { id: 'two', col: 2, row: 0, colSpan: 1, rowSpan: 1 },
          { id: 'three', col: 0, row: 1, colSpan: 1, rowSpan: 1 },
          { id: 'four', col: 2, row: 1, colSpan: 1, rowSpan: 1 },
        ],
      },
    },
    { id: 'footer', col: 1, row: 3, colSpan: 3, rowSpan: 1 },
  ],
};

const lines = (...text: string[]) => text.join('\n');

const NESTED_CONTENT = lines(
  '# A grid in a cell',
  '',
  '::one::',
  '',
  '### One',
  '',
  'A cell of the page holds a grid.',
  '',
  '::two::',
  '',
  '### Two',
  '',
  'Its cells are regions as any other.',
  '',
  '::three::',
  '',
  '### Three',
  '',
  '::four::',
  '',
  '### Four',
  '',
);

const CONTENT = lines(
  '# A slide on a template',
  '',
  '::left::',
  '',
  '### One',
  '',
  'The template says where the regions are.',
  '',
  '::middle::',
  '',
  '### Two',
  '',
  'The slide says what is in them.',
  '',
  '::right::',
  '',
  '- Select a region',
  '- Type in it',
  '- Join it to the next',
  '',
);

const meta = {
  title: 'ui/react-ui-slides/SlideEditor',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...editorTranslations, ...gridLayoutTranslations, ...menuTranslations],
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * One slide on a page of a header, three columns and a footer.
 *
 * Test:
 * 1. Every region of the page has a dashed frame; the slide inside the frames is the slide on the right, drawn by the
 *    same component, and nothing in it stands anywhere else.
 * 2. Click a region: its frame turns solid. Shift-click another to select both; Escape clears the selection.
 * 3. Double-click a region, or select it and press Enter: its markdown opens where it stands. Type, and the slide on
 *    the right and the markdown under it follow. Escape closes it.
 * 4. Select "left" and "middle" and press "Join regions": the two are one box, and the markdown says
 *    `::left+middle::`. "Take regions apart" puts them back, and the first keeps the text.
 * 5. Select "left" and "right": "Join regions" is off, since the box of those two would lie over "middle".
 * 6. Select a region and press Delete: it says nothing, and its marker is gone from the markdown.
 * 7. "Undo" and "Redo" (or Cmd/Ctrl-Z) step through each of these; everything typed in one box is one step.
 * 8. Select the empty footer and press "Image": type an address under the slide, and the picture takes the whole
 *    region; the button beside it switches between fitting inside the region and filling it, and the cross takes
 *    the picture out. "Image" is off for a region that already says something.
 * 9. There is nothing here that moves a line of the page: the template has an editor of its own.
 */
export const Default: Story = {
  args: { content: CONTENT, template: PAGE },
};

const TWO_COLS = lines(
  '---',
  'layout: two-cols',
  '---',
  '',
  '# A layout is a template',
  '',
  'Its slots are the regions.',
  '',
  '::right::',
  '',
  '### Right',
  '',
  'The margins and the gap are tracks.',
  '',
);

/**
 * A slide on a named layout, with no template given: the editor takes the template the layout is.
 *
 * Test:
 * 1. Two frames, one over each column, inside the page's margins.
 * 2. Type in either; the markdown keeps the first column's text before any marker, as the layout reads it.
 * 3. Select both and join them: one box from margin to margin, written as `::default+right::`.
 */
export const Layout: Story = {
  args: { content: TWO_COLS },
};

/**
 * A page one of whose cells holds a grid: the regions are the cells of both, and two are joined only within one grid.
 *
 * Test:
 * 1. Six regions are framed: the title, the footer, and the four cells of the grid under the title.
 * 2. Select "One" and Shift-click "Two", then join them: one box over both and the gutter between them.
 * 3. Select the title and Shift-click "Three": they stand in different grids, and the join button stays disabled.
 */
export const Nested: Story = {
  args: { content: NESTED_CONTENT, template: NESTED_PAGE },
};

/** A page with nothing on it yet. */
export const Empty: Story = {
  args: { content: '', template: PAGE },
};

const frames = (canvasElement: HTMLElement) => [
  ...canvasElement.querySelectorAll<HTMLElement>('[data-testid="slide-editor.region"]'),
];

const frame = (canvasElement: HTMLElement, key: string) => {
  const found = frames(canvasElement).find((frame) => frame.dataset.box === key);
  if (!found) {
    throw new Error(`No region ${key}`);
  }
  return found;
};

const markdown = (canvasElement: HTMLElement) =>
  canvasElement.querySelector<HTMLElement>('[data-testid="slide-editor.story.markdown"]')?.dataset.value ?? '';

const slideOf = (root: Element | null) => {
  const slide = root?.querySelector<HTMLElement>('[data-slide]');
  if (!slide) {
    throw new Error('No slide');
  }
  return slide;
};

type Box = { left: number; top: number; width: number; height: number };

/**
 * Where everything a slide draws stands, in the pixels of its own canvas: the boxes of its template and each block
 * of markdown in them. Two drawings of one slide at different sizes are the same drawing when these are the same.
 */
const drawn = (slide: HTMLElement): Map<string, Box> => {
  const origin = slide.getBoundingClientRect();
  const scale = origin.width / CANVAS.width;
  const boxes = new Map<string, Box>();
  slide.querySelectorAll<HTMLElement>('[data-region]').forEach((region) => {
    [region, ...region.querySelectorAll<HTMLElement>('[data-source]')].forEach((element, index) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      boxes.set(`${region.dataset.region}:${index === 0 ? 'box' : element.dataset.source}`, {
        left: (left - origin.left) / scale,
        top: (top - origin.top) / scale,
        width: width / scale,
        height: height / scale,
      });
    });
  });
  return boxes;
};

const HALF_PIXEL = 0.5;

const expectSame = async (a: Map<string, Box>, b: Map<string, Box>) => {
  await expect([...a.keys()]).toEqual([...b.keys()]);
  for (const [key, box] of a) {
    const other = b.get(key);
    for (const side of ['left', 'top', 'width', 'height'] as const) {
      const distance = Math.abs(box[side] - (other?.[side] ?? Number.NaN));
      if (!(distance <= HALF_PIXEL)) {
        throw new Error(`${key} ${side}: ${box[side]} edited, ${other?.[side]} presented`);
      }
    }
  }
};

/** Types into the open region as a keyboard does, which the editor's own input handling takes. */
const type = (canvasElement: HTMLElement, text: string) => {
  const content = canvasElement.querySelector<HTMLElement>('[data-editing] .cm-content');
  if (!content) {
    throw new Error('No region is open');
  }
  content.focus();
  canvasElement.ownerDocument.execCommand('insertText', false, text);
};

export const IdenticalTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const editor = () => slideOf(canvasElement.querySelector('[data-testid="slide-editor.content"]'));
    const presented = () => slideOf(canvasElement.querySelector('[data-testid="slide-editor.story.presented"]'));
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(5));
    await waitFor(() => expect(drawn(presented()).size).toBeGreaterThan(8));
    // 1. Edited and presented, the slide is the same drawing: every box and every block, to half a canvas pixel.
    await expectSame(drawn(editor()), drawn(presented()));
    // 2. A frame stands exactly on the box it frames.
    const slide = editor();
    for (const region of frames(canvasElement)) {
      const box = slide.querySelector(`[data-region="${region.dataset.region}"]`)?.getBoundingClientRect();
      const own = region.getBoundingClientRect();
      await expect(Math.abs(own.left - (box?.left ?? Number.NaN))).toBeLessThanOrEqual(HALF_PIXEL);
      await expect(Math.abs(own.top - (box?.top ?? Number.NaN))).toBeLessThanOrEqual(HALF_PIXEL);
      await expect(Math.abs(own.width - (box?.width ?? Number.NaN))).toBeLessThanOrEqual(HALF_PIXEL);
      await expect(Math.abs(own.height - (box?.height ?? Number.NaN))).toBeLessThanOrEqual(HALF_PIXEL);
    }
    // 3. Selecting a region moves nothing, and nor does joining two: the rest of the slide stays where it was.
    const before = drawn(editor());
    await userEvent.click(frame(canvasElement, 'left'));
    await expectSame(drawn(editor()), before);
    await fireEvent.click(frame(canvasElement, 'middle'), { shiftKey: true });
    await userEvent.click(await within(canvasElement).findByTestId('slide-editor.join'));
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(4));
    await expectSame(drawn(editor()), drawn(presented()));
    const after = drawn(editor());
    for (const key of ['title:box', 'right:box', 'footer:box']) {
      await expect(after.get(key)).toEqual(before.get(key));
    }
  },
};

export const NestedTest: Story = {
  args: Nested.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = () => slideOf(canvasElement.querySelector('[data-testid="slide-editor.content"]'));
    const presented = () => slideOf(canvasElement.querySelector('[data-testid="slide-editor.story.presented"]'));
    // 1. The regions are the cells with no grid of their own, across both grids, in the order they are read.
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(6));
    await expect(frames(canvasElement).map((frame) => frame.dataset.box)).toEqual([
      'title',
      'one',
      'two',
      'three',
      'four',
      'footer',
    ]);
    await expect(frame(canvasElement, 'one').dataset.grid).toBe('cards');
    await expect(frame(canvasElement, 'title').dataset.grid).toBeUndefined();
    await waitFor(() => expect(drawn(presented()).size).toBeGreaterThan(8));
    // 2. Edited and presented, the slide is the same drawing, the grid in the cell included.
    await expectSame(drawn(editor()), drawn(presented()));
    // 3. A frame stands exactly on the box it frames, whichever grid the box is in.
    const onBoxes = async () => {
      const slide = editor();
      for (const region of frames(canvasElement)) {
        const box = slide.querySelector(`[data-region="${region.dataset.region}"]`)?.getBoundingClientRect();
        const own = region.getBoundingClientRect();
        await expect(Math.abs(own.left - (box?.left ?? Number.NaN))).toBeLessThanOrEqual(HALF_PIXEL);
        await expect(Math.abs(own.top - (box?.top ?? Number.NaN))).toBeLessThanOrEqual(HALF_PIXEL);
        await expect(Math.abs(own.width - (box?.width ?? Number.NaN))).toBeLessThanOrEqual(HALF_PIXEL);
        await expect(Math.abs(own.height - (box?.height ?? Number.NaN))).toBeLessThanOrEqual(HALF_PIXEL);
      }
    };
    await onBoxes();
    // 4. Regions of different grids make no box: there is nothing to join.
    await userEvent.click(frame(canvasElement, 'title'));
    await fireEvent.click(frame(canvasElement, 'three'), { shiftKey: true });
    await expect(await canvas.findByTestId('slide-editor.join')).toBeDisabled();
    // 5. Two neighbours of one grid are joined, over the gutter between them, and the slide is still one drawing.
    await userEvent.click(frame(canvasElement, 'one'));
    await fireEvent.click(frame(canvasElement, 'two'), { shiftKey: true });
    await userEvent.click(await canvas.findByTestId('slide-editor.join'));
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(5));
    await expect(frame(canvasElement, 'one').dataset.region).toBe('one+two');
    await expect(frame(canvasElement, 'one').dataset.placement).toBe('0 0 3 1');
    await expect(markdown(canvasElement)).toContain('::one+two::');
    await expectSame(drawn(editor()), drawn(presented()));
    await onBoxes();
    // 6. Taken apart, each is its own region again.
    await userEvent.click(await canvas.findByTestId('slide-editor.split'));
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(6));
  },
};

export const SelectTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const selected = () => frames(canvasElement).filter((frame) => frame.getAttribute('aria-selected') === 'true');
    const keys = () => selected().map((frame) => frame.dataset.box);
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(5));
    await expect(frames(canvasElement).map((frame) => frame.dataset.placement)).toEqual([
      '1 0 3 1',
      '1 1 1 2',
      '2 1 1 2',
      '3 1 1 2',
      '1 3 3 1',
    ]);
    // 1. A click selects one region; with Shift held it adds another, or takes one away.
    await userEvent.click(frame(canvasElement, 'left'));
    await expect(keys()).toEqual(['left']);
    await userEvent.click(frame(canvasElement, 'right'));
    await expect(keys()).toEqual(['right']);
    await fireEvent.click(frame(canvasElement, 'left'), { shiftKey: true });
    await expect(keys()).toEqual(['left', 'right']);
    await fireEvent.click(frame(canvasElement, 'right'), { shiftKey: true });
    await expect(keys()).toEqual(['left']);
    // 2. Escape clears the selection.
    await fireEvent.keyDown(frame(canvasElement, 'left'), { key: 'Escape' });
    await expect(keys()).toEqual([]);
  },
};

export const EditTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const original = CONTENT;
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(5));
    await expect(await canvas.findByTestId('slide-editor.undo')).toBeDisabled();
    // 1. A double click opens the region's markdown where it stands, and the slide leaves its room empty.
    await userEvent.dblClick(frame(canvasElement, 'middle'));
    await waitFor(() => expect(canvasElement.querySelector('[data-editing] .cm-content')).not.toBeNull());
    await expect(canvasElement.querySelector('[data-editing] .cm-content')?.textContent).toContain('### Two');
    const slide = slideOf(canvasElement.querySelector('[data-testid="slide-editor.content"]'));
    await expect(getComputedStyle(slide.querySelector('[data-region="middle"]') ?? slide).visibility).toBe('hidden');
    // 2. What is typed is written to the slide as it is typed, and the other regions keep their markdown.
    type(canvasElement, 'Edited. ');
    await waitFor(() => expect(markdown(canvasElement)).toContain('::middle::\n\nEdited. ### Two'));
    await expect(markdown(canvasElement)).toContain('::left::\n\n### One');
    // 3. Escape closes the region and leaves it selected, with the keyboard still on it.
    await fireEvent.keyDown(canvasElement.querySelector('[data-editing] .cm-content') ?? canvasElement, {
      key: 'Escape',
    });
    await waitFor(() => expect(canvasElement.querySelector('[data-editing]')).toBeNull());
    await expect(frame(canvasElement, 'middle').getAttribute('aria-selected')).toBe('true');
    await expect(frame(canvasElement, 'middle')).toHaveFocus();
    // 4. Enter opens the selected region again; a second run of typing joins nothing to the first.
    await fireEvent.keyDown(frame(canvasElement, 'middle'), { key: 'Enter' });
    await waitFor(() => expect(canvasElement.querySelector('[data-editing] .cm-content')).not.toBeNull());
    await fireEvent.keyDown(canvasElement.querySelector('[data-editing] .cm-content') ?? canvasElement, {
      key: 'Escape',
    });
    // 5. Everything typed in the box is one step to undo, and comes back with redo.
    await userEvent.click(await canvas.findByTestId('slide-editor.undo'));
    await waitFor(() => expect(markdown(canvasElement)).toBe(original));
    await userEvent.click(await canvas.findByTestId('slide-editor.redo'));
    await waitFor(() => expect(markdown(canvasElement)).toContain('Edited. ### Two'));
    // 6. Delete empties the selected region, and its marker goes with what it said.
    await userEvent.click(frame(canvasElement, 'middle'));
    await fireEvent.keyDown(frame(canvasElement, 'middle'), { key: 'Delete' });
    await waitFor(() => expect(markdown(canvasElement)).not.toContain('::middle::'));
    await expect(frames(canvasElement)).toHaveLength(5);
  },
};

/** While a box is open the toolbar formats it, beside the slide's own tools; closed, the slide's tools stand alone. */
export const FormatTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(5));
    await expect(canvas.queryByRole('button', { name: 'Bold' })).toBeNull();
    // 1. Opening a box adds the formatting tools; the slide's tools stay.
    await userEvent.dblClick(frame(canvasElement, 'middle'));
    await opened(canvasElement);
    const bold = await canvas.findByRole('button', { name: 'Bold' });
    await expect(canvas.getByTestId('slide-editor.join')).toBeInTheDocument();
    // 2. A tool formats what is selected in the box, which writes it to the slide.
    await userEvent.click(canvasElement.querySelector<HTMLElement>('[data-editing] .cm-content') ?? canvasElement);
    await userEvent.keyboard('{Meta>}a{/Meta}');
    await userEvent.click(bold);
    await waitFor(() => expect(markdown(canvasElement)).toMatch(/::middle::\n\n.*\*\*/));
    await opened(canvasElement);
    // 3. Closed, the formatting tools go.
    await escape(canvasElement);
    await closed(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Bold' })).toBeNull();
    await expect(canvas.getByTestId('slide-editor.toolbar')).toBeInTheDocument();
  },
};

const opened = (canvasElement: HTMLElement) =>
  waitFor(() => expect(canvasElement.querySelector('[data-editing] .cm-content')).not.toBeNull());

const closed = (canvasElement: HTMLElement) =>
  waitFor(() => expect(canvasElement.querySelector('[data-editing]')).toBeNull());

const escape = (canvasElement: HTMLElement) =>
  fireEvent.keyDown(canvasElement.querySelector('[data-editing] .cm-content') ?? canvasElement, { key: 'Escape' });

export const IndentTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(5));
    // 1. Text indented as code is written with its indentation, so the slide says what the open region shows.
    await userEvent.dblClick(frame(canvasElement, 'footer'));
    await opened(canvasElement);
    type(canvasElement, '    indented');
    await waitFor(() => expect(markdown(canvasElement)).toContain('::footer::\n\n    indented\n'));
    // 2. Presented, it is the code it was typed as.
    const presented = slideOf(canvasElement.querySelector('[data-testid="slide-editor.story.presented"]'));
    await waitFor(() =>
      expect(presented.querySelector('[data-region="footer"] pre')?.textContent).toContain('indented'),
    );
  },
};

export const SessionTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(5));
    // 1. A region is typed in, closed, opened again and typed in once more.
    await userEvent.dblClick(frame(canvasElement, 'middle'));
    await opened(canvasElement);
    type(canvasElement, 'First. ');
    await waitFor(() => expect(markdown(canvasElement)).toContain('First.'));
    await escape(canvasElement);
    await closed(canvasElement);
    await fireEvent.keyDown(frame(canvasElement, 'middle'), { key: 'Enter' });
    await opened(canvasElement);
    type(canvasElement, 'Second. ');
    await waitFor(() => expect(markdown(canvasElement)).toContain('Second.'));
    await escape(canvasElement);
    await closed(canvasElement);
    // 2. Each time the region was open is a step of its own to undo: the first undo takes back the second only.
    await userEvent.click(await canvas.findByTestId('slide-editor.undo'));
    await waitFor(() => expect(markdown(canvasElement)).not.toContain('Second.'));
    await expect(markdown(canvasElement)).toContain('First.');
    await userEvent.click(await canvas.findByTestId('slide-editor.undo'));
    await waitFor(() => expect(markdown(canvasElement)).toBe(CONTENT));
  },
};

export const FocusTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(5));
    // 1. A click on another region closes the open one, and the keyboard stays where the pointer put it.
    await userEvent.dblClick(frame(canvasElement, 'left'));
    await opened(canvasElement);
    await userEvent.click(frame(canvasElement, 'middle'));
    await closed(canvasElement);
    await expect(frame(canvasElement, 'middle').getAttribute('aria-selected')).toBe('true');
    await expect(frame(canvasElement, 'middle')).toHaveFocus();
    // 2. Escape still hands the keyboard back to the region it closes.
    await fireEvent.keyDown(frame(canvasElement, 'middle'), { key: 'Enter' });
    await opened(canvasElement);
    await escape(canvasElement);
    await closed(canvasElement);
    await expect(frame(canvasElement, 'middle')).toHaveFocus();
  },
};

/** A picture small enough to write here: one grey pixel. */
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAICAgP///ywAAAAAAQABAAACAkQBADs=';

export const ImageTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const original = CONTENT;
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(5));
    const picture = await canvas.findByTestId('slide-editor.picture');
    // 1. A picture is for one region that says nothing yet: not for none, and not for one with text.
    await expect(picture).toBeDisabled();
    await userEvent.click(frame(canvasElement, 'left'));
    await expect(picture).toBeDisabled();
    await userEvent.click(frame(canvasElement, 'footer'));
    await waitFor(() => expect(picture).toBeEnabled());
    await expect(canvas.queryByTestId('slide-editor.image')).toBeNull();
    // 2. Asking for a picture opens its address, and writes nothing until there is one.
    await userEvent.click(picture);
    const address = await canvas.findByTestId('slide-editor.image-url');
    await expect(markdown(canvasElement)).toBe(original);
    await fireEvent.change(address, { target: { value: PIXEL } });
    await waitFor(() => expect(markdown(canvasElement)).toContain(`::footer::\n\n![](${PIXEL} "contain")`));
    // 3. The picture has the whole of its region, in the editor as it is presented.
    const edited = slideOf(canvasElement.querySelector('[data-testid="slide-editor.content"]'));
    const presented = slideOf(canvasElement.querySelector('[data-testid="slide-editor.story.presented"]'));
    for (const slide of [edited, presented]) {
      const region = slide.querySelector<HTMLElement>('[data-region="footer"]');
      await waitFor(() => expect(region?.dataset.fit).toBe('contain'));
      const box = region?.getBoundingClientRect();
      const image = region?.querySelector('img')?.getBoundingClientRect();
      await expect(Math.abs((image?.width ?? 0) - (box?.width ?? Number.NaN))).toBeLessThanOrEqual(HALF_PIXEL);
      await expect(Math.abs((image?.height ?? 0) - (box?.height ?? Number.NaN))).toBeLessThanOrEqual(HALF_PIXEL);
    }
    await expectSame(drawn(edited), drawn(presented));
    // 4. The button beside the address says what it would do, and does it.
    const fit = await canvas.findByTestId('slide-editor.image-fit');
    await expect(fit.dataset.fit).toBe('contain');
    await userEvent.click(fit);
    await waitFor(() => expect(markdown(canvasElement)).toContain(`![](${PIXEL} "cover")`));
    await waitFor(() => expect(edited.querySelector<HTMLElement>('[data-region="footer"]')?.dataset.fit).toBe('cover'));
    // 5. The change of fit is a step of its own to undo, and the address is another.
    await userEvent.click(await canvas.findByTestId('slide-editor.undo'));
    await waitFor(() => expect(markdown(canvasElement)).toContain(`![](${PIXEL} "contain")`));
    await userEvent.click(await canvas.findByTestId('slide-editor.undo'));
    await waitFor(() => expect(markdown(canvasElement)).toBe(original));
    await userEvent.click(await canvas.findByTestId('slide-editor.redo'));
    await waitFor(() => expect(markdown(canvasElement)).toContain(`![](${PIXEL} "contain")`));
    // 6. The cross takes the picture out: the region says nothing, and can be given a picture again.
    await userEvent.click(frame(canvasElement, 'footer'));
    await userEvent.click(await canvas.findByTestId('slide-editor.image-clear'));
    await waitFor(() => expect(markdown(canvasElement)).not.toContain('::footer::'));
    await waitFor(() => expect(canvas.queryByTestId('slide-editor.image')).toBeNull());
    await expect(picture).toBeEnabled();
  },
};

export const JoinTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const join = () => canvas.findByTestId('slide-editor.join');
    const split = () => canvas.findByTestId('slide-editor.split');
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(5));
    // 1. With one region selected there is nothing to join or to take apart.
    await userEvent.click(frame(canvasElement, 'left'));
    await expect(await join()).toBeDisabled();
    await expect(await split()).toBeDisabled();
    // 2. Two regions with another between them make no box of their own.
    await fireEvent.click(frame(canvasElement, 'right'), { shiftKey: true });
    await expect(await join()).toBeDisabled();
    // 3. Two that stand side by side are joined: one box over both, saying what they said, in order.
    await userEvent.click(frame(canvasElement, 'left'));
    await fireEvent.click(frame(canvasElement, 'middle'), { shiftKey: true });
    await userEvent.click(await join());
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(4));
    await expect(frame(canvasElement, 'left').dataset.region).toBe('left+middle');
    await expect(frame(canvasElement, 'left').dataset.placement).toBe('1 1 2 2');
    await expect(frame(canvasElement, 'left').getAttribute('aria-selected')).toBe('true');
    await expect(markdown(canvasElement)).toContain(
      '::left+middle::\n\n### One\n\nThe template says where the regions are.\n\n### Two',
    );
    // 4. Taken apart, each cell is its own region again and the first keeps the text.
    await userEvent.click(await split());
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(5));
    await expect(markdown(canvasElement)).toContain('::left::\n\n### One');
    await expect(markdown(canvasElement)).not.toContain('::middle::');
    // 5. Each of the two is a step to undo.
    await userEvent.click(await canvas.findByTestId('slide-editor.undo'));
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(4));
    await userEvent.click(await canvas.findByTestId('slide-editor.undo'));
    await waitFor(() => expect(markdown(canvasElement)).toBe(CONTENT));
  },
};

export const LayoutTest: Story = {
  args: Layout.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = () => slideOf(canvasElement.querySelector('[data-testid="slide-editor.content"]'));
    const presented = () => slideOf(canvasElement.querySelector('[data-testid="slide-editor.story.presented"]'));
    // 1. The layout's slots are the regions, on the tracks of the template the layout is.
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(2));
    await expect(frames(canvasElement).map((frame) => `${frame.dataset.region}: ${frame.dataset.placement}`)).toEqual([
      'default: 1 1 1 1',
      'right: 3 1 1 1',
    ]);
    await waitFor(() => expect(drawn(presented()).size).toBeGreaterThan(4));
    await expectSame(drawn(editor()), drawn(presented()));
    // 2. What is typed in the first region stays before any marker, and the frontmatter is kept as written.
    await userEvent.dblClick(frame(canvasElement, 'default'));
    await waitFor(() => expect(canvasElement.querySelector('[data-editing] .cm-content')).not.toBeNull());
    type(canvasElement, 'First. ');
    await waitFor(() => expect(markdown(canvasElement)).toContain('---\n\nFirst. # A layout is a template'));
    await expect(markdown(canvasElement).startsWith('---\nlayout: two-cols\n---\n')).toBe(true);
    await expect(markdown(canvasElement)).not.toContain('::default::');
    await fireEvent.keyDown(canvasElement.querySelector('[data-editing] .cm-content') ?? canvasElement, {
      key: 'Escape',
    });
    // 3. Joined, the two columns are one box across the gap between them.
    await fireEvent.click(frame(canvasElement, 'right'), { shiftKey: true });
    await userEvent.click(await canvas.findByTestId('slide-editor.join'));
    await waitFor(() => expect(frames(canvasElement)).toHaveLength(1));
    await expect(frame(canvasElement, 'default').dataset.placement).toBe('1 1 3 1');
    await expect(markdown(canvasElement)).toContain('::default+right::');
    await expectSame(drawn(editor()), drawn(presented()));
  },
};
