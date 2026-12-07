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
        'template.role.body.label': 'Body',
        'template.role.header.label': 'Header',
        'template.role.footer.label': 'Footer',
        'template.role.label': 'What the cell holds',
        'template.role.auto.label': 'From its rows',
        'template.page.label': 'Page',
        'template.edge.left.label': 'Left gutter',
        'template.edge.right.label': 'Right gutter',
        'template.edge.header.label': 'Header row',
        'template.edge.footer.label': 'Footer row',
        'template.size.label': 'Page size',
        'template.unit.label': 'Unit guides are put on',
      },
    },
  },
] as const satisfies Theme.Resource[];
