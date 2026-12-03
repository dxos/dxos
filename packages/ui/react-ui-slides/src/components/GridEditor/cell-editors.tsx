//
// Copyright 2026 DXOS.org
//

import { type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import * as Atom from 'effect/reactivity/Atom';
import React, { type ComponentType, useMemo } from 'react';

import { Editor } from '@dxos/react-ui-editor';
import { MenuBuilder } from '@dxos/react-ui-menu';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import {
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
  editorClassNames,
  scrollbarAutohide,
} from '@dxos/ui-editor';

import { translationKey } from '#translations';

import {
  CELL_ALIGNMENTS,
  type CellAlignment,
  type GridCellTag,
  IMAGE_FITS,
  type ImageFit,
  isSafeUrl,
} from '../../markdown/index.ts';
import { CANVAS } from '../MarkdownSlide/theme.ts';

export type GridCellEditorProps = {
  /** The cell's markdown. */
  content: string;
  /** The tag the cell is written with; absent for content written straight into the grid. */
  tag?: GridCellTag;
  /** The cell tag's attributes, as written. */
  attributes: Record<string, string>;
  selected: boolean;
  /** The size text is drawn at, in the slide canvas's pixels, and the smallest it may be made to fit the cell. */
  fontSize: number;
  minFontSize: number;
  onChange: (content: string) => void;
  /** Writes an attribute on the cell's tag, or takes it off when `value` is absent. */
  onAttributeChange: (name: string, value: string | undefined) => void;
  /** The grid's own box, which what an editor floats beside its cell stays inside. */
  boundary?: Element | null;
};

/** An editor for one kind of cell; the first whose `match` accepts a cell's markdown draws it. */
export type GridCellEditor = {
  id: string;
  match: (content: string) => boolean;
  component: ComponentType<GridCellEditorProps>;
};

//
// Markdown
//

/** Text starts at the cell's edge: a document's centred column would set a wide cell's title adrift in it. */
const CELL_SLOTS = { content: { className: 'w-full px-3! py-2!' } };

/**
 * The editor's type scale in em: the document editor's is in rem, which a cell's own font size could not scale. Each
 * line height is that of the heading that takes it, as a ratio of the heading's size.
 */
const cellTypeScale = EditorView.theme({
  '&': {
    '--text-base': '1em',
    '--text-base--line-height': '1.5',
    '--text-lg': '1.125em',
    '--text-lg--line-height': '1.5',
    '--text-xl': '1.25em',
    '--text-xl--line-height': '1.4',
    '--text-2xl': '1.5em',
    '--text-2xl--line-height': '1.4',
    '--text-3xl': '1.875em',
    '--text-3xl--line-height': '1.35',
    '--text-4xl--line-height': '1.3',
  },
});

/** The finest step the search for a size that fits takes, in canvas pixels. */
const FONT_STEP = 1;

/**
 * One canvas pixel at the size the grid is drawn: the grid is a size container, so its text grows and shrinks with it
 * as a slide's does with its canvas.
 */
const CANVAS_PIXEL = `min(100cqw / ${CANVAS.width}, 100cqh / ${CANVAS.height})`;

const fits = ({ scrollWidth, scrollHeight, clientWidth, clientHeight }: HTMLElement): boolean =>
  // Scroll sizes are whole pixels, so a fraction of one is not an overflow.
  scrollWidth <= clientWidth + 1 && scrollHeight <= clientHeight + 1;

/** Draws the editor's text at `size`, or at the largest size down to `min` at which nothing overflows the cell. */
const fitText = (view: EditorView, size: number, min: number) => {
  const draw = (value: number) => {
    view.dom.style.fontSize = `calc(${CANVAS_PIXEL} * ${value})`;
  };
  draw(size);
  if (min < size && !fits(view.scrollDOM)) {
    let [low, high] = [min, size];
    while (high - low > FONT_STEP) {
      const middle = (low + high) / 2;
      draw(middle);
      if (fits(view.scrollDOM)) {
        low = middle;
      } else {
        high = middle;
      }
    }
    draw(low);
  }
  view.requestMeasure();
};

/** Keeps the text fitted as it is edited and as the cell is resized. */
const fittedText = (size: number, min: number): Extension => [
  cellTypeScale,
  ViewPlugin.define((view) => {
    const observer = new ResizeObserver(() => fitText(view, size, min));
    observer.observe(view.scrollDOM);
    return { destroy: () => observer.disconnect() };
  }),
  EditorView.updateListener.of((update) => {
    if (update.docChanged) {
      fitText(update.view, size, min);
    }
  }),
];

const ALIGN_ICONS: Record<CellAlignment, string> = {
  start: 'ph--text-align-left--regular',
  center: 'ph--text-align-center--regular',
  end: 'ph--text-align-right--regular',
};

const MarkdownCell = ({
  content,
  tag,
  attributes,
  fontSize,
  minFontSize,
  boundary,
  onChange,
  onAttributeChange,
}: GridCellEditorProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const themeMode = Hooks.useThemeMode();
  const placeholder = t('grid.cell.placeholder');
  const extensions = useMemo(
    () => [
      // The grid keeps the one history, across every cell and the tracks; a tab stop so Enter on the cell finds it.
      createBasicExtensions({ history: false, lineWrapping: true, placeholder, tabbable: true }),
      createThemeExtensions({ themeMode, slots: CELL_SLOTS }),
      createMarkdownExtensions(),
      decorateMarkdown(),
      scrollbarAutohide(),
      fittedText(fontSize, minFontSize),
    ],
    [themeMode, placeholder, fontSize, minFontSize],
  );

  // A card sets its own text, so only a plain cell takes an alignment.
  const alignable = tag !== 'card';
  const align = CELL_ALIGNMENTS.find((value) => value === attributes.align) ?? CELL_ALIGNMENTS[0];
  const attributeChange = Hooks.useDynamicRef(onAttributeChange);
  const alignActions = useMemo(
    () =>
      alignable
        ? Atom.make(
            MenuBuilder.make()
              .separator('line')
              .group(
                'align',
                {
                  label: ['grid.align.label', { ns: translationKey }],
                  iconOnly: true,
                  variant: 'toggleGroup',
                  selectCardinality: 'single',
                  // The group marks the item whose id this is.
                  value: `align-${align}`,
                },
                (group) => {
                  for (const value of CELL_ALIGNMENTS) {
                    group.action(
                      `align-${value}`,
                      {
                        label: [`grid.align.${value}.label`, { ns: translationKey }],
                        icon: ALIGN_ICONS[value],
                        checked: align === value,
                        testId: `grid-editor.align.${value}`,
                      },
                      // The default is the absence of the attribute, so the markup says only what differs from it.
                      () => attributeChange.current('align', value === CELL_ALIGNMENTS[0] ? undefined : value),
                    );
                  }
                },
              )
              .build(),
          )
        : undefined,
    [alignable, align, attributeChange],
  );

  return (
    <Editor.Root>
      <Editor.View
        classNames={editorClassNames()}
        extensions={extensions}
        // The cell around it is the stop Escape returns to; a second one here would draw a second ring.
        focusable={false}
        value={content}
        onChange={onChange}
      />
      {/* A cell has no room for a toolbar; the grid has no search to open, and a slide is no place for a task list or a table. */}
      <Editor.FloatingToolbar
        showSearch={false}
        showTaskList={false}
        showTable={false}
        customActions={alignActions}
        boundary={boundary}
      />
    </Editor.Root>
  );
};

/** Markdown in the editor every document uses; it accepts any cell, so it goes last. */
export const markdownCellEditor: GridCellEditor = {
  id: 'markdown',
  match: () => true,
  component: MarkdownCell,
};

//
// Image
//

const IMAGE = /^\s*!\[([^\]]*)\]\(([^)\s]*)\)\s*$/;

/** The markdown of a cell that holds one image and nothing else. */
export const imageMarkdown = (src: string, alt = ''): string => `![${alt}](${src})`;

const FIT_ICONS: Record<ImageFit, string> = {
  cover: 'ph--arrows-out--regular',
  contain: 'ph--arrows-in--regular',
};

const isImageFit = (value: string | undefined): value is ImageFit => IMAGE_FITS.some((fit) => fit === value);

const ImageCell = ({ content, attributes, selected, onChange, onAttributeChange }: GridCellEditorProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const [, alt = '', src = ''] = IMAGE.exec(content) ?? [];
  const drawable = src.length > 0 && isSafeUrl(src, true);
  const fit = isImageFit(attributes.fit) ? attributes.fit : 'contain';
  const other = fit === 'cover' ? 'contain' : 'cover';

  return (
    <div className='relative size-full grid place-items-center overflow-hidden'>
      {drawable ? (
        <img src={src} alt={alt} data-fit={fit} className='size-full object-contain data-[fit=cover]:object-cover' />
      ) : (
        <Icon.Icon icon='ph--image--regular' size='xl' classNames='text-fg-subtle' />
      )}
      {selected && (
        <div className='absolute inset-x-1 bottom-1 flex gap-1'>
          <Input.Root
            aria-label={t('grid.image-url.label')}
            placeholder={t('grid.image-url.placeholder')}
            value={src}
            onChange={(event) => onChange(imageMarkdown(event.target.value.trim(), alt))}
          />
          <Button.Root
            icon={FIT_ICONS[other]}
            iconOnly
            variant='ghost'
            label={t(`grid.image-fit.${other}.label`)}
            data-testid='grid-editor.image-fit'
            onClick={() => onAttributeChange('fit', other)}
          />
          <Button.Root
            icon='ph--x--regular'
            iconOnly
            variant='ghost'
            label={t('grid.image-clear.label')}
            onClick={() => onChange('')}
          />
        </div>
      )}
    </div>
  );
};

/** One markdown image, drawn to fill the cell, with its address editable while the cell is selected. */
export const imageCellEditor: GridCellEditor = {
  id: 'image',
  match: (content) => IMAGE.test(content),
  component: ImageCell,
};

export const defaultCellEditors: readonly GridCellEditor[] = [imageCellEditor, markdownCellEditor];
