//
// Copyright 2026 DXOS.org
//

import React, { type ReactElement, useMemo, useState } from 'react';

import { Listbox } from '@dxos/react-ui-list';
import { type LayoutName, LAYOUTS } from '@dxos/react-ui-slides';
import { type Template, templateRegionKeys } from '@dxos/react-ui-slides/dialect';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Popover from '@dxos/react-ui/Popover';

import { PresenterNamespace } from '../../namespace.ts';
import { Slide } from '../Slide/index.ts';

// Placeholder content per thumbnail, so each layout shows how it places a title, text and columns.
const sample = (layout: LayoutName): string => {
  const head = `---\nlayout: ${layout}\n---\n`;
  switch (layout) {
    case 'two-cols':
      return `${head}# Left\n\n- Point\n- Point\n\n::right::\n\n# Right\n\n- Point`;
    case 'two-cols-header':
      return `${head}# Header\n\n::left::\n\n- Left\n\n::right::\n\n- Right`;
    case 'three-cols':
      return `${head}# One\n\n- Point\n\n::middle::\n\n# Two\n\n- Point\n\n::right::\n\n# Three\n\n- Point`;
    case 'two-by-two':
      return `${head}# One\n\n::right::\n\n# Two\n\n::bottom-left::\n\n# Three\n\n::bottom-right::\n\n# Four`;
    case 'quote':
      return `${head}> A quotation.`;
    case 'fact':
      return `${head}# 100%\n\nA fact`;
    case 'image':
    case 'image-left':
    case 'image-right':
      return `${head}# Title\n\nText beside the image.`;
    case 'none':
      return `${head}Raw content`;
    default:
      return `${head}# Title\n\nSupporting text`;
  }
};

/** A slide that says each region's name in the region, so a thumbnail shows where a page puts what. */
const pageSample = (page: Template): string =>
  templateRegionKeys(page)
    .map((key) => `::${key}::\n\n${key}`)
    .join('\n\n');

/** A page the presentation keeps, as the picker lists it. */
export type LayoutPickerTemplate = { id: string; label: string; page: Template };

// A page's item is told from a layout's by this prefix, which no layout's name starts with.
const TEMPLATE_PREFIX = 'template:';

export type LayoutPickerProps = {
  /** The selected layout; none when the picker chooses a layout for something new. */
  value?: LayoutName;
  onChange: (layout: LayoutName) => void;
  /** The pages the slide's presentation keeps, listed before the layouts. */
  templates?: readonly LayoutPickerTemplate[];
  /** The page the slide is laid out on, which is then the selection in the layout's place. */
  template?: string;
  /** Without it the pages are not listed. */
  onTemplateChange?: (id: string) => void;
  /** Replaces the default layout button, e.g. the caret of a split button. */
  trigger?: ReactElement;
};

/**
 * Toolbar button opening a grid of layout thumbnails; picking one sets the slide's `layout:`.
 */
export const LayoutPicker = ({
  value,
  onChange,
  templates,
  template,
  onTemplateChange,
  trigger,
}: LayoutPickerProps) => {
  const { t } = Hooks.useTranslation(PresenterNamespace.key);
  const [open, setOpen] = useState(false);
  const pages = onTemplateChange ? (templates ?? []) : [];
  const options = useMemo(
    () => [
      ...pages.map(({ id, label }) => ({ value: `${TEMPLATE_PREFIX}${id}`, label })),
      ...LAYOUTS.map((layout) => ({ value: layout, label: t(`layout.${layout}.label`) })),
    ],
    [pages, t],
  );
  return (
    <Popover.Root open={open} onOpenChange={({ open }) => setOpen(open)}>
      <Popover.Trigger asChild>
        {trigger ?? (
          <Button.Root
            data-testid='presenter.slide-toolbar.layout'
            icon='ph--layout--regular'
            iconOnly
            variant='ghost'
            label={t('slide-layout.label')}
          />
        )}
      </Popover.Trigger>
      {/* The grid is wider than a popover's default cap, so the cap is lifted to the viewport. */}
      <Popover.Content classNames='max-w-[calc(100vw-1rem)] overflow-auto'>
        {/* Thumbnails mount only while open, since each one renders a full slide. */}
        {open && (
          <Listbox.Root
            items={options}
            tiles={4}
            value={template ? `${TEMPLATE_PREFIX}${template}` : value}
            onValueChange={(next) => {
              const page = pages.find(({ id }) => `${TEMPLATE_PREFIX}${id}` === next);
              const layout = LAYOUTS.find((name) => name === next);
              if (page) {
                onTemplateChange?.(page.id);
                setOpen(false);
              } else if (layout) {
                onChange(layout);
                setOpen(false);
              }
            }}
          >
            <Listbox.Content aria-label={t('slide-layout.label')} classNames='w-[40rem] p-2'>
              {pages.map(({ id, page }) => (
                <Listbox.Item
                  key={id}
                  id={`${TEMPLATE_PREFIX}${id}`}
                  data-testid='presenter.slide-toolbar.template'
                  classNames='text-xs'
                >
                  <div className='relative flex aspect-video pointer-events-none border border-separator'>
                    <Slide.Root source={{ kind: 'markdown', id, content: pageSample(page), template: page }}>
                      <Slide.Frame>
                        <Slide.Content />
                      </Slide.Frame>
                    </Slide.Root>
                  </div>
                  <Listbox.ItemText />
                </Listbox.Item>
              ))}
              {LAYOUTS.map((layout) => (
                <Listbox.Item
                  key={layout}
                  id={layout}
                  data-testid={`presenter.slide-toolbar.layout.${layout}`}
                  classNames='text-xs'
                >
                  <div className='relative flex aspect-video pointer-events-none border border-separator'>
                    <Slide.Root source={{ kind: 'markdown', id: layout, content: sample(layout) }}>
                      <Slide.Frame>
                        <Slide.Content />
                      </Slide.Frame>
                    </Slide.Root>
                  </div>
                  <Listbox.ItemText />
                </Listbox.Item>
              ))}
            </Listbox.Content>
          </Listbox.Root>
        )}
      </Popover.Content>
    </Popover.Root>
  );
};
