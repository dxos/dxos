//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

export const translationKey = '@dxos/react-ui-grid-layout';

export const translations = [
  {
    'en-US': {
      [translationKey]: {
        'grid.undo.label': 'Undo',
        'grid.redo.label': 'Redo',
        'grid.columns.label': 'Columns',
        'grid.columns.item_one': '{{count}} column',
        'grid.columns.item_other': '{{count}} columns',
        'grid.rows.label': 'Rows',
        'grid.rows.item_one': '{{count}} row',
        'grid.rows.item_other': '{{count}} rows',
        'grid.distribute.label': 'Distribute evenly',
        'grid.remove-cell.label': 'Remove cell',
        'grid.resize-cell.label': 'Resize cell',
        'grid.guide-columns.label': 'Move column guide',
        'grid.guide-rows.label': 'Move row guide',
        'grid.ruler-columns.label': 'Columns',
        'grid.ruler-rows.label': 'Rows',
        'grid.track-columns.label': 'Column {{index}}',
        'grid.track-rows.label': 'Row {{index}}',
        'grid.track-size.label': 'Track size',
        'grid.cells.label': 'Cells',
        'grid.align.label': 'Place content down the cell',
        'grid.align.start.label': 'Top',
        'grid.align.center.label': 'Middle',
        'grid.align.end.label': 'Bottom',
        'grid.justify.label': 'Place content across the cell',
        'grid.justify.start.label': 'Start',
        'grid.justify.center.label': 'Center',
        'grid.justify.end.label': 'End',
        'grid.nest.label': 'Divide the cell with a grid',
        'grid.unnest.label': 'Remove the grid in the cell',
        'grid.enter.label': 'Edit the grid in the cell',
        'grid.leave.label': 'Back to the grid around',
        'grid.path.root.label': 'Grid',
        'grid.cell-name.label': 'Cell name',
        'grid.cell-name.placeholder': 'Name',
      },
    },
  },
] as const satisfies Theme.Resource[];
