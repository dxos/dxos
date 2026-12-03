//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, { type CSSProperties, type PropsWithChildren, useMemo } from 'react';

import { createContext } from '@dxos/react-hooks';
import { Util } from '@dxos/react-ui';
import { mx } from '@dxos/ui-theme';

import {
  type LayoutRect,
  type Placement,
  type Template,
  type TemplateCellAlign,
  placementRect,
  templateLines,
} from '../../template/index.ts';

type TemplateViewContextValue = {
  template: Template;
  /** The lines of each axis in the pixels of the page's canvas. */
  cols: readonly number[];
  rows: readonly number[];
};

const [TemplateViewProvider, useTemplateView] = createContext<TemplateViewContextValue>('TemplateView');

const percent = (value: number, total: number): string => `${(value / total) * 100}%`;

/** A box of the page's canvas as a share of the page, so it stands on the same lines at any size of the page. */
const rectStyle = (template: Template, { left, top, width, height }: LayoutRect): CSSProperties => ({
  left: percent(left, template.width),
  top: percent(top, template.height),
  width: percent(width, template.width),
  height: percent(height, template.height),
});

//
// Root
//

type TemplateViewRootProps = PropsWithChildren<{
  template: Template;
}>;

/**
 * A page laid out on a template. The page is positioned from the template's sizes alone, never from what it holds,
 * so content cannot move a line and whatever draws through it (an editor, a presented slide) draws the same boxes.
 * It takes its width from where it is put and its height from the template's ratio.
 */
const TemplateViewRoot = Util.composable<HTMLDivElement, TemplateViewRootProps>(
  ({ children, template, ...props }, forwardedRef) => {
    const cols = useMemo(() => templateLines(template, 'cols'), [template]);
    const rows = useMemo(() => templateLines(template, 'rows'), [template]);
    const { style, ...rest } = Util.composableProps<HTMLDivElement>(props, { classNames: 'relative min-w-0 min-h-0' });
    return (
      <TemplateViewProvider template={template} cols={cols} rows={rows}>
        <div
          {...rest}
          data-template={template.name}
          style={{ aspectRatio: `${template.width} / ${template.height}`, ...style }}
          ref={forwardedRef}
        >
          {children}
        </div>
      </TemplateViewProvider>
    );
  },
);

TemplateViewRoot.displayName = 'TemplateView.Root';

//
// Cell
//

const ALIGN: Record<TemplateCellAlign, string> = {
  start: 'justify-start',
  center: 'justify-center',
  end: 'justify-end',
};

const JUSTIFY: Record<TemplateCellAlign, string> = {
  start: 'items-start text-start',
  center: 'items-center text-center',
  end: 'items-end text-end',
};

type TemplateViewCellProps = PropsWithChildren<{
  /** The tracks the cell covers: a cell of the template, or the box around several that are filled as one. */
  placement: Placement;
  /** Where content stands down the cell, and across it. */
  align?: TemplateCellAlign;
  justify?: TemplateCellAlign;
}>;

/** One box of the page, over the tracks of `placement`, with its content set down and across it. */
const TemplateViewCell = Util.composable<HTMLDivElement, TemplateViewCellProps>(
  ({ children, placement, align, justify, ...props }, forwardedRef) => {
    const { template, cols, rows } = useTemplateView('TemplateView.Cell');
    const { col, row, colSpan, rowSpan } = placement;
    const { style, ...rest } = Util.composableProps<HTMLDivElement>(props, {
      classNames: mx('absolute flex flex-col min-w-0 min-h-0', align && ALIGN[align], justify && JUSTIFY[justify]),
    });
    return (
      <div
        {...rest}
        data-placement={`${col} ${row} ${colSpan} ${rowSpan}`}
        style={{ ...rectStyle(template, placementRect(cols, rows, placement)), ...style }}
        ref={forwardedRef}
      >
        {children}
      </div>
    );
  },
);

TemplateViewCell.displayName = 'TemplateView.Cell';

export { TemplateViewCell as Cell, TemplateViewRoot as Root, rectStyle, useTemplateView };

export type { TemplateViewCellProps as CellProps, TemplateViewRootProps as RootProps };
