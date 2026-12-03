//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

export const translationKey = '@dxos/react-ui-slides';

export const translations = [
  {
    'en-US': {
      [translationKey]: {
        'slide.undo.label': 'Undo',
        'slide.redo.label': 'Redo',
        'slide.join.label': 'Join regions',
        'slide.split.label': 'Take regions apart',
        'slide.region.placeholder': 'Type here',
        'slide.image.label': 'Image',
        'slide.image-url.label': 'Image URL',
        'slide.image-url.placeholder': 'Image URL',
        'slide.image-fit.cover.label': 'Fill the region',
        'slide.image-fit.contain.label': 'Fit inside the region',
        'slide.image-clear.label': 'Remove image',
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
        'template.role.label': 'What the cell holds',
        'template.role.auto.label': 'From its rows',
        'template.align.label': 'Place content down the cell',
        'template.align.start.label': 'Top',
        'template.align.center.label': 'Middle',
        'template.align.end.label': 'Bottom',
        'template.justify.label': 'Place content across the cell',
        'template.justify.start.label': 'Start',
        'template.justify.center.label': 'Center',
        'template.justify.end.label': 'End',
        'template.page.label': 'Page',
        'template.edge.left.label': 'Left gutter',
        'template.edge.right.label': 'Right gutter',
        'template.edge.header.label': 'Header row',
        'template.edge.footer.label': 'Footer row',
        'template.size.label': 'Page size',
        'template.cell-name.label': 'Cell name',
        'template.cell-name.placeholder': 'Name',
      },
    },
  },
] as const satisfies Theme.Resource[];
