//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

export const translationKey = '@dxos/react-ui-document';

export const translations = [
  {
    'en-US': {
      [translationKey]: {
        'comment.label': 'Add comment',

        'block.label': 'Block style',
        'block.paragraph.label': 'Paragraph',
        'block.heading1.label': 'Heading 1',
        'block.heading2.label': 'Heading 2',
        'block.heading3.label': 'Heading 3',
        'block.codeblock.label': 'Code block',

        'formatting.label': 'Formatting',
        'formatting.strong.label': 'Bold',
        'formatting.emphasis.label': 'Italic',
        'formatting.underline.label': 'Underline',
        'formatting.strikethrough.label': 'Strikethrough',
        'formatting.code.label': 'Code',
        'formatting.link.label': 'Link',

        'list.label': 'Lists',
        'list.bullet.label': 'Bullet list',
        'list.ordered.label': 'Numbered list',
        'list.blockquote.label': 'Block quote',
        'list.codeblock.label': 'Code block',

        'table.label': 'Table',
        'table.insert.label': 'Insert table',
        'table.add-row.label': 'Add row below',
        'table.add-column.label': 'Add column after',
        'table.delete-row.label': 'Delete row',
        'table.delete-column.label': 'Delete column',
        'table.merge.label': 'Merge cells',
        'table.split.label': 'Split cell',
        'table.header.label': 'Toggle header cell',

        'image.label': 'Insert image',
        'image.upload.label': 'Upload image',
        'search.label': 'Search',
        'undo.label': 'Undo',
        'redo.label': 'Redo',
      },
    },
  },
] as const satisfies Theme.Resource[];
