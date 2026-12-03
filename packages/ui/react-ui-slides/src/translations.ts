//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

export const translationKey = '@dxos/react-ui-slides';

export const translations = [
  {
    'en-US': {
      [translationKey]: {
        'grid.empty.message': 'No grid to edit.',
        'grid.create.label': 'Create grid',
        'grid.undo.label': 'Undo',
        'grid.redo.label': 'Redo',
        'grid.split-columns.label': 'Split into columns',
        'grid.split-columns.item_one': '{{count}} column',
        'grid.split-columns.item_other': '{{count}} columns',
        'grid.split-rows.label': 'Split into rows',
        'grid.split-rows.item_one': '{{count}} row',
        'grid.split-rows.item_other': '{{count}} rows',
        'grid.distribute-columns.label': 'Make columns even',
        'grid.distribute-rows.label': 'Make rows even',
        'grid.fit-column.label': 'Size column to fit',
        'grid.fit-row.label': 'Size row to fit',
        'grid.align.label': 'Align text',
        'grid.align.start.label': 'Align left',
        'grid.align.center.label': 'Align center',
        'grid.align.end.label': 'Align right',
        'grid.image.label': 'Image',
        'grid.remove-cell.label': 'Remove cell',
        'grid.preview.label': 'Show as presented',
        'grid.resize-columns.label': 'Resize columns',
        'grid.resize-rows.label': 'Resize rows',
        'grid.cell.placeholder': 'Type here',
        'grid.image-url.placeholder': 'Image URL',
        'grid.image-url.label': 'Image URL',
        'grid.image-fit.cover.label': 'Fill the cell',
        'grid.image-fit.contain.label': 'Fit inside the cell',
        'grid.image-clear.label': 'Remove image',
        'template.undo.label': 'Undo',
        'template.redo.label': 'Redo',
        'template.columns.label': 'Columns of the main grid',
        'template.columns.item_one': '{{count}} column',
        'template.columns.item_other': '{{count}} columns',
        'template.rows.label': 'Rows of the main grid',
        'template.rows.item_one': '{{count}} row',
        'template.rows.item_other': '{{count}} rows',
        'template.distribute.label': 'Distribute evenly',
        'template.remove-cell.label': 'Remove cell',
        'template.resize-cell.label': 'Resize cell',
        'template.guide-columns.label': 'Move column guide',
        'template.guide-rows.label': 'Move row guide',
        'template.ruler-columns.label': 'Columns',
        'template.ruler-rows.label': 'Rows',
        'template.cells.label': 'Cells',
        'template.role.body.label': 'Body',
        'template.role.header.label': 'Header',
        'template.role.footer.label': 'Footer',
      },
    },
  },
] as const satisfies Theme.Resource[];
