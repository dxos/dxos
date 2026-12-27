//
// Copyright 2023 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useMemo, useState } from 'react';

import { random } from '@dxos/random';
import { withAttention } from '@dxos/react-ui-attention/testing';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { deleteItem, hashtag, join, listItemToString, outliner, toggleTask, treeFacet } from '@dxos/ui-editor';

import { type EditorController, type EditorMenuGroup, EditorMenuProvider } from '../components/index.ts';
import { EditorStory, type EditorStoryArgs, generateList } from './testing/index.ts';

type StoryArgs = EditorStoryArgs;

const DefaultStory = (props: StoryArgs) => {
  const [controller, setController] = useState<EditorController | null>(null);

  const extensions = useMemo(() => [outliner(), hashtag()], []);
  const commandGroups: EditorMenuGroup[] = useMemo(
    () => [
      {
        id: 'outliner-actions',
        items: [
          {
            id: 'toggle-checkbox',
            label: 'Toggle checkbox',
            keyBinding: 'alt+t',
            onSelect: ({ view }) => {
              toggleTask(view);
            },
          },
          {
            id: 'delete-row',
            label: 'Delete',
            keyBinding: { macos: 'meta+backspace', windows: 'ctrl+backspace' },
            onSelect: ({ view }) => {
              deleteItem(view);
            },
          },
        ],
      },
    ],
    [],
  );

  const getView = useCallback(() => controller?.view ?? null, [controller]);

  return (
    <EditorMenuProvider
      getView={getView}
      groups={commandGroups}
      onSelect={({ view, item }) => {
        if (item.onSelect) {
          return item.onSelect({ view, head: view.state.selection.main.head });
        }
      }}
    >
      <EditorStory
        ref={setController}
        {...props}
        extensions={extensions}
        debugCustom={(view) => {
          const tree = view.state.facet(treeFacet);
          const lines: string[] = [];
          tree.traverse((item) => lines.push(listItemToString(item)));
          return <pre className='p-1 overflow-auto text-xs text-green-800 dark:text-green-200'>{lines.join('\n')}</pre>;
        }}
      />
    </EditorMenuProvider>
  );
};

const meta = {
  title: 'ui/react-ui-editor/Outliner',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' }), withAttention()],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  args: {},
};

export const Paragraphs: Story = {
  args: {
    text: generateList({
      depth: 3,
      children: [2, 3],
      content: () => random.lorem.paragraph(),
    }),
  },
};

export const Basic: Story = {
  args: {
    debug: 'raw+tree',
    text: join(
      //
      '- [ ] A',
      '- [ ] B',
      '- [ ] C',
      '- [ ] D',
      '- [ ] E',
      '- [ ] F',
      '- [ ] G',
    ),
  },
};

export const Nested: Story = {
  args: {
    // debug: 'raw+tree',
    text: join(
      //
      '- [ ] A',
      '  - [ ] B',
      '- [ ] C',
      '  - [ ] D',
      '    - [ ] E',
      '    - [ ] F',
      '- [ ] G',
    ),
  },
};

/** Rows without a checkbox, alone and mixed with tasks; `Alt-t` or the row menu toggles between them. */
export const Bullets: Story = {
  args: {
    debug: 'raw+tree',
    text: join(
      //
      '- A',
      '- B',
      '  - C',
      '  - [ ] D',
      '- [ ] E',
      '  - F',
      '- G',
    ),
  },
};

/** Prose and headings around and between lists: islands the outline parses as separate lists. */
export const Mixed: Story = {
  args: {
    debug: 'raw+tree',
    text: join(
      //
      '- [ ] Draft the plan',
      '- [ ] Review it',
      '',
      '## Notes',
      '',
      'Plain markdown between the lists: **bold**, a [link](https://dxos.org), and `code`.',
      '',
      '- [ ] Ship',
      '  - [ ] Tag the release',
      '',
      'Trailing paragraph.',
      '',
    ),
  },
};

export const Continuation: Story = {
  args: {
    text: join(
      //
      '- [ ] A',
      '- [ ] B',
      'Continuation line.',
      '- [ ] C',
      '',
      '- [ ] D',
      '- [ ] E',
      '- [ ] F',
      '- [ ] G',
      '',
    ),
  },
};
