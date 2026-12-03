//
// Copyright 2026 DXOS.org
//

import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { type Extension, Prec } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { tags } from '@lezer/highlight';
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
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import {
  CELL_ALIGNMENTS,
  type CellAlignment,
  type GridCellTag,
  IMAGE_FITS,
  type ImageFit,
  isSafeUrl,
  serializeCell,
} from '../../markdown/index.ts';
import { MarkdownSlideFragment } from '../MarkdownSlide/index.ts';
import { CANVAS, theme } from '../MarkdownSlide/theme.ts';
import { useSlideColorScheme } from '../SlideTheme/index.ts';

export type GridCellEditorProps = {
  /** The cell's markdown. */
  content: string;
  /** The tag the cell is written with; absent for content written straight into the grid. */
  tag?: GridCellTag;
  /** The cell tag's attributes, as written. */
  attributes: Record<string, string>;
  selected: boolean;
  /** Draws the cell as the slide presents it, in the box the editor gives it. */
  preview?: boolean;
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
 * One canvas pixel at the size the grid is drawn: the grid is a size container, so its text grows and shrinks with it
 * as a slide's does with its canvas.
 */
const CANVAS_PIXEL = `min(100cqw / ${CANVAS.width}, 100cqh / ${CANVAS.height})`;

/** The space between two blocks of a cell, in canvas pixels: the `gap-8` the presented cell is given. */
const BLOCK_GAP = 32;

/** How far the slide sets a list's text in from the cell's edge, in canvas pixels: the `ml-*` of the list and the `pl-6` of its item. */
const LIST_INDENT = { bullet: 88, ordered: 152 };

/** A heading's size as a share of the body's, which the cell's own font size then scales with the rest. */
const headingSize = (level: number): string => `${theme.headingText[level - 1] / theme.cellText.body}em`;

const HEADING_LEADING = '1.25';

/**
 * The slide's type in the editor, so a cell reads the same edited as presented: the theme's fonts and colors, and its
 * heading sizes in em, where the document editor's are in rem, which a cell's own font size could not scale.
 */
const slideType = EditorView.theme({
  '&': {
    '--text-base': '1em',
    '--text-lg': headingSize(4),
    '--text-xl': headingSize(3),
    '--text-2xl': headingSize(2),
    '--text-3xl': headingSize(1),
    '--text-base--line-height': HEADING_LEADING,
    '--text-lg--line-height': HEADING_LEADING,
    '--text-xl--line-height': HEADING_LEADING,
    '--text-2xl--line-height': HEADING_LEADING,
    '--text-3xl--line-height': HEADING_LEADING,
    '--text-4xl--line-height': HEADING_LEADING,
    '--color-cm-heading': 'var(--slide-heading, var(--slide-accent))',
    '--cm-bullet-list-indent': `calc(${CANVAS_PIXEL} * ${LIST_INDENT.bullet})`,
    '--cm-ordered-list-indent': `calc(${CANVAS_PIXEL} * ${LIST_INDENT.ordered})`,
    'color': 'var(--slide-fg)',
  },
  '& .cm-scroller': {
    fontFamily: 'var(--slide-font-body)',
  },
  // A cell that sets a title sets it tight, as the slide does; the cell says which with the variable.
  '& .cm-line': {
    lineHeight: 'var(--grid-cell-leading, 1.625)',
  },
  '& .cm-line span': {
    fontFamily: 'inherit',
  },
  '& .cm-slide-heading': {
    fontFamily: 'var(--slide-font-heading) !important',
    fontWeight: '400 !important',
  },
  '& .cm-line:has(.cm-slide-heading)': {
    lineHeight: HEADING_LEADING,
  },
  // The blank line markdown puts between two blocks is as tall as the space the slide leaves between them.
  '& .cm-line:has(> br:only-child):not(:first-child):not(:last-child)': {
    lineHeight: `calc(${CANVAS_PIXEL} * ${BLOCK_GAP})`,
  },
});

/** Marks a heading for the theme above, which sets it in the slide's own face and weight. */
const slideHighlight = HighlightStyle.define([
  { tag: [tags.heading, tags.heading1, tags.heading2, tags.heading3], class: 'cm-slide-heading' },
  { tag: tags.heading4, class: 'cm-slide-heading uppercase' },
]);

// Over the document editor's own rules, which are as specific and as important, and would otherwise win by their place.
const slideTypography: Extension = Prec.highest([slideType, syntaxHighlighting(slideHighlight)]);

/** The finest step the search for a size that fits takes, in canvas pixels. */
const FONT_STEP = 1;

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
  slideTypography,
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

/** A box of the cell's size in canvas pixels, drawn at the grid's scale, which the grid writes on itself. */
const PRESENTED =
  'absolute top-0 left-0 origin-top-left w-[calc(100%/var(--grid-canvas-scale))] ' +
  'h-[calc(100%/var(--grid-canvas-scale))] [scale:var(--grid-canvas-scale)] ' +
  // The blocks stand one gap apart and no more, as the editor's lines do, whether the cell's tag wraps them or not.
  'flex flex-col gap-8 [&>div]:flex [&>div]:flex-col [&>div]:gap-8 ' +
  '[&_ul]:my-0 [&_ol]:my-0 [&_blockquote]:my-0 [&_table]:my-0';

const MarkdownCell = ({
  content,
  tag,
  attributes,
  preview,
  fontSize,
  minFontSize,
  boundary,
  onChange,
  onAttributeChange,
}: GridCellEditorProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  // The slide's own scheme where its theme forces one, so the caret and the selection show on its background.
  const appMode = Hooks.useThemeMode();
  const themeMode = useSlideColorScheme() ?? appMode;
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

  const markup = useMemo(() => serializeCell({ tag, attributes, content }), [tag, attributes, content]);

  return (
    <Editor.Root>
      <Editor.View
        // Presented, the editor stays laid out under the slide's drawing, so a track sized to its text keeps its size.
        classNames={mx(editorClassNames(), preview && 'invisible')}
        extensions={extensions}
        // The cell around it is the stop Escape returns to; a second one here would draw a second ring.
        focusable={false}
        value={content}
        onChange={onChange}
      />
      {/* A cell has no room for a toolbar; the grid has no search to open, and a slide is no place for a task list or a table. */}
      {!preview && (
        <Editor.FloatingToolbar
          showSearch={false}
          showTaskList={false}
          showTable={false}
          customActions={alignActions}
          boundary={boundary}
        />
      )}
      {preview && (
        <div className='dx-cover px-3 py-2 overflow-hidden'>
          <div className='relative size-full'>
            <MarkdownSlideFragment classNames={PRESENTED} content={markup} />
          </div>
        </div>
      )}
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
