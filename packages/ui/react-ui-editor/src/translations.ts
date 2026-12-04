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
        'table.column.insert-before.label': 'Insert column left',
        'table.column.insert-after.label': 'Insert column right',
        'table.column.move-before.label_one': 'Move column left',
        'table.column.move-before.label_other': 'Move columns left',
        'table.column.move-after.label_one': 'Move column right',
        'table.column.move-after.label_other': 'Move columns right',
        'table.column.remove.label_one': 'Remove column',
        'table.column.remove.label_other': 'Remove columns',
        'table.row.label': 'Row',
        'table.row.insert-before.label': 'Insert row above',
        'table.row.insert-after.label': 'Insert row below',
        'table.row.move-before.label_one': 'Move row up',
        'table.row.move-before.label_other': 'Move rows up',
        'table.row.move-after.label_one': 'Move row down',
        'table.row.move-after.label_other': 'Move rows down',
        'table.row.remove.label_one': 'Remove row',
        'table.row.remove.label_other': 'Remove rows',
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
