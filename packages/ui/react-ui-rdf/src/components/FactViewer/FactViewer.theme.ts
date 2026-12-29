//
// Copyright 2026 DXOS.org
//

import { tv } from '@dxos/ui-theme';

/**
 * Tailwind-variants theme for the {@link FactViewer} composite. Consumers call
 * `factViewerTheme.styles()` for the per-slot class functions; each accepts an optional
 * `{ class: … }` override for per-instance merging (mirrors the react-ui-list theme pattern).
 */
const factViewerStyles = tv({
  slots: {
    // Toolbar spacer pushing the view toggles to the inline-end edge.
    toolbarSpacer: 'grow',

    // List view.
    // The list virtualizes its groups, which space themselves along the scroll axis only.
    listViewport: 'flex flex-col px-2',

    // Graph view.
    graphContent: 'overflow-hidden',
    graphTree: 'dx-fill',

    // Subject group card.
    group: 'shrink-0 flex flex-col dx-card-surface border border-separator-subtle rounded-sm overflow-hidden',
    groupHeader: 'flex px-4 pt-2 items-center justify-between',
    groupRows: 'flex flex-col gap-2 p-2',
    groupConflict: 'flex items-center gap-1',

    // Fact row.
    row: 'flex flex-col items-stretch gap-2 px-2 py-1',
    rowQuote: 'text-sm text-fg-muted italic',
    rowGrid: 'grid grid-cols-[1fr_5rem] items-center justify-between gap-2',
    rowTriple: 'w-full grid grid-cols-[1fr_1rem_1fr_1rem_1fr] items-center flex-wrap',
    cell: 'bg-input-surface border border-separator-subtle rounded-sm px-1 text-sm font-medium whitespace-nowrap truncate',
    // The icon has a ruled column of its own, so the text of every term starts at the same place.
    term: 'grid grid-cols-[1.125rem_1fr] min-w-0 bg-input-surface border border-separator-subtle rounded-sm text-sm font-medium',
    termIcon: 'grid place-items-center border-e border-separator-subtle',
    termLabel: 'px-1 truncate',
    cellDivider: 'border border-separator-subtle',
    rowMeta: 'flex items-center justify-end gap-2 shrink-0',
    rowConfidence: 'text-xs text-fg-subtle',
    rowAttribution: 'truncate text-xs text-fg-subtle text-right',
    // Selectable text inside a selectable row, so the TriG can be copied.
    rowTurtle: 'p-2 overflow-x-auto text-xs select-text cursor-text bg-input-surface rounded-sm',
  },
  variants: {
    // Conflicting facts get a warning rule on the inline-start edge.
    conflicting: {
      true: { row: 'border-s-2 border-warning-border' },
    },
  },
});

/** react-ui-rdf FactViewer theme: call `.styles()` for per-slot class functions. */
export const factViewerTheme = {
  styles: factViewerStyles,
};
