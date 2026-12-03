//
// Copyright 2026 DXOS.org
//

import { type Template, type TemplateCell, type TemplateCellAlign, type TemplateTrack } from './template.ts';

/** The classes that lay a template out with CSS grid: the container's, and each cell's by its id. */
export type TemplateClasses = {
  container: string;
  cells: { id: string; name?: string; classNames: string }[];
};

/** A share with a floor of zero, as Tailwind's own `grid-cols-3` writes one, so content cannot widen its track. */
const trackValue = ({ unit, value }: TemplateTrack): string => (unit === 'fr' ? `minmax(0,${value}fr)` : `${value}rem`);

const isEven = (tracks: readonly TemplateTrack[]): boolean =>
  tracks.every((track) => track.unit === 'fr' && track.value === 1);

/** `grid-cols-3` for even shares, else the tracks spelled out as an arbitrary value. */
const tracksClass = (prefix: 'grid-cols' | 'grid-rows', tracks: readonly TemplateTrack[]): string =>
  isEven(tracks) ? `${prefix}-${tracks.length}` : `${prefix}-[${tracks.map(trackValue).join('_')}]`;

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

const spanClass = (prefix: 'col' | 'row', start: number, span: number): string[] => [
  `${prefix}-start-${start + 1}`,
  ...(span > 1 ? [`${prefix}-span-${span}`] : []),
];

/** A cell's classes: where it stands, how its content is placed, and the classes it states. */
export const templateCellClasses = (cell: TemplateCell): string =>
  [
    ...spanClass('col', cell.col, cell.colSpan),
    ...spanClass('row', cell.row, cell.rowSpan),
    'flex flex-col min-w-0 min-h-0',
    ...(cell.align ? [ALIGN[cell.align]] : []),
    ...(cell.justify ? [JUSTIFY[cell.justify]] : []),
    ...(cell.classNames ? [cell.classNames] : []),
  ].join(' ');

/**
 * A template as Tailwind classes. The names are made here, at run time, so a stylesheet only holds them when this
 * output is written into a source file; to draw a template in a running app use `TemplateView`. A `rem` is the
 * document's here, where a slide's is 16 pixels of its scaled canvas.
 */
export const templateToTailwind = (template: Template): TemplateClasses => ({
  container: [
    'grid',
    tracksClass('grid-cols', template.cols),
    tracksClass('grid-rows', template.rows),
    `aspect-[${template.width}/${template.height}]`,
  ].join(' '),
  cells: template.cells.map((cell) => ({
    id: cell.id,
    ...(cell.name !== undefined && { name: cell.name }),
    classNames: templateCellClasses(cell),
  })),
});

const escapeAttribute = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

/** The template as markup: a grid container and one element for each cell, in reading order, named by `data-region`. */
export const templateToHtml = (template: Template): string => {
  const { container, cells } = templateToTailwind(template);
  const order = [...template.cells]
    .sort((a, b) => a.row - b.row || a.col - b.col)
    .map((cell) => cells.find((other) => other.id === cell.id))
    .flatMap((cell) => (cell ? [cell] : []));
  return [
    `<div class="${escapeAttribute(container)}">`,
    ...order.map(
      ({ id, name, classNames }) =>
        `  <div data-region="${escapeAttribute(name ?? id)}" class="${escapeAttribute(classNames)}"></div>`,
    ),
    '</div>',
  ].join('\n');
};
