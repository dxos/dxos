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
        'grid.column.insert-before.label': 'Insert column left',
        'grid.column.insert-after.label': 'Insert column right',
        'grid.column.move-before.label_one': 'Move column left',
        'grid.column.move-before.label_other': 'Move columns left',
        'grid.column.move-after.label_one': 'Move column right',
        'grid.column.move-after.label_other': 'Move columns right',
        'grid.column.remove.label_one': 'Remove column',
        'grid.column.remove.label_other': 'Remove columns',
        'grid.row.insert-before.label': 'Insert row above',
        'grid.row.insert-after.label': 'Insert row below',
        'grid.row.move-before.label_one': 'Move row up',
        'grid.row.move-before.label_other': 'Move rows up',
        'grid.row.move-after.label_one': 'Move row down',
        'grid.row.move-after.label_other': 'Move rows down',
        'grid.row.remove.label_one': 'Remove row',
        'grid.row.remove.label_other': 'Remove rows',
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
        'grid.leave.label': 'Edit the outer grid',
        'grid.path.root.label': 'Grid',
        'grid.cell-name.label': 'Cell name',
        'grid.cell-name.placeholder': 'Name',
      },
    },
  },
] as const satisfies Theme.Resource[];
