//
// Copyright 2026 DXOS.org
//

import React, { type ComponentType, useMemo } from 'react';

import { Editor } from '@dxos/react-ui-editor';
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

import { IMAGE_FITS, type ImageFit, isSafeUrl } from '../../markdown/index.ts';

export type GridCellEditorProps = {
  /** The cell's markdown. */
  content: string;
  /** The cell tag's attributes, as written. */
  attributes: Record<string, string>;
  selected: boolean;
  onChange: (content: string) => void;
  /** Writes an attribute on the cell's tag, or takes it off when `value` is absent. */
  onAttributeChange: (name: string, value: string | undefined) => void;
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

const MarkdownCell = ({ content, onChange }: GridCellEditorProps) => {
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
    ],
    [themeMode, placeholder],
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
