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
        'grid.role.label': 'Role',
        'grid.role.header.label': 'Header',
        'grid.role.body.label': 'Body',
        'grid.role.footer.label': 'Footer',
        'grid.align.label': 'Align text',
        'grid.align.start.label': 'Align left',
        'grid.align.center.label': 'Align center',
        'grid.align.end.label': 'Align right',
        'grid.image.label': 'Image',
        'grid.remove-cell.label': 'Remove cell',
        'grid.resize-columns.label': 'Resize columns',
        'grid.resize-rows.label': 'Resize rows',
        'grid.cell.placeholder': 'Type here',
        'grid.image-url.placeholder': 'Image URL',
        'grid.image-url.label': 'Image URL',
        'grid.image-fit.cover.label': 'Fill the cell',
        'grid.image-fit.contain.label': 'Fit inside the cell',
        'grid.image-clear.label': 'Remove image',
      },
    },
  },
] as const satisfies Theme.Resource[];
