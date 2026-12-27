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
        'comment.label': 'Add comment',
        'format.label': 'Format',
        'image.label': 'Insert image',
        'undo.label': 'Undo',
        'redo.label': 'Redo',
        'insert.label': 'Insert',

        'search.label': 'Search',
        'search.modes.label': 'Match',
        'search.case-sensitive.label': 'Match case',
        'search.whole-word.label': 'Match whole words',
        'search.regexp.label': 'Use a regular expression',
        'search.previous.label': 'Previous match',
        'search.next.label': 'Next match',
        'search.select-all.label': 'Select all matches',
        'search.close.label': 'Close search',
        'search.replace.label': 'Replace',
        'search.replace-all.label': 'Replace all',
        'search.position.message': '{{current}} of {{total}}',
        'search.empty.message': 'No results',
        'search.invalid.message': 'Invalid expression',

        'block.label': 'Block',
        'block.blockquote.label': 'Block quote',
        'block.codeblock.label': 'Code block',
        'block.table.label': 'Insert table',

        'formatting.label': 'Formatting',
        'formatting.strong.label': 'Bold',
        'formatting.emphasis.label': 'Italic',
        'formatting.strikethrough.label': 'Strikethrough',
        'formatting.code.label': 'Code',
        'formatting.link.label': 'Link',

        'list.label': 'List',
        'list.bullet.label': 'Bullet list',
        'list.ordered.label': 'Numbered list',
        'list.task.label': 'Task list',

        'heading.label': 'Block style',
        'heading-level.label_zero': 'Paragraph',
        'heading-level.label_one': 'Heading {{count}}',
        'heading-level.label_other': 'Heading {{count}}',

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
