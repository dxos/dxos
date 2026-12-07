//
// Copyright 2023 DXOS.org
//

import { translations as gridTranslations } from '@dxos/react-ui-grid-layout/translations';
import type * as Theme from '@dxos/react-ui/Theme';

export const translationKey = '@dxos/react-ui-editor';

export const translations = [
  {
    'en-US': {
      [translationKey]: {
        'comment.label': 'Create comment',
        'format.label': 'Format',
        'image.label': 'Insert image',
        'insert.label': 'Insert',
        'search.label': 'Search',

        'block.label': 'Block',
        'block.blockquote.label': 'Block quote',
        'block.codeblock.label': 'Code block',
        'block.table.label': 'Create table',

        'formatting.label': 'Formatting',
        'formatting.strong.label': 'Bold',
        'formatting.emphasis.label': 'Italics',
        'formatting.strikethrough.label': 'Strikethrough',
        'formatting.code.label': 'Code',
        'formatting.link.label': 'Link',

        'list.label': 'List',
        'list.bullet.label': 'Bullet list',
        'list.ordered.label': 'Numbered list',
        'list.task.label': 'Task list',

        'heading.label': 'Heading level',
        'heading-level.label_zero': 'Paragraph',
        'heading-level.label_one': 'Heading level {{count}}',
        'heading-level.label_other': 'Heading level {{count}}',

        'view-mode.label': 'Editor view',
        'view-mode.preview.label': 'Preview',
        'view-mode.source.label': 'Source',
        'view-mode.readonly.label': 'Read only',

        'table.cell.label': 'Row {{row}}, column {{column}}',
        'table.column.label': 'Column',
        'table.row.label': 'Row',
        'table.align.label': 'Align column',
        'table.align.left.label': 'Align left',
        'table.align.center.label': 'Align center',
        'table.align.right.label': 'Align right',
        'table.source.label': 'Edit as markdown',
      },
    },
  },
  // The table editor is drawn by the grid editor, whose labels come with it.
  ...gridTranslations,
] as const satisfies Theme.Resource[];
