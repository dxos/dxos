//
// Copyright 2026 DXOS.org
//

import { openSearchPanel } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useState } from 'react';

import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { type SearchPanel, searchPanel } from '@dxos/ui-editor';

import { translations } from '#translations';

import { SearchPanelPortal } from './SearchBar.tsx';

/** A bare editor of its own, which hands its search to the bar as any host's does. */
const DefaultStory = ({ readOnly = false }: { readOnly?: boolean }) => {
  const [panel, setPanel] = useState<SearchPanel>();
  const mount = useCallback(
    (parent: HTMLDivElement | null) => {
      if (!parent) {
        return;
      }
      const doc = 'One potato, two potato,\nthree potato, four.\nFive potato, six potato,\nseven potato, more.';
      const view = new EditorView({
        parent,
        state: EditorState.create({
          doc,
          selection: { anchor: 4, head: 10 },
          extensions: [searchPanel(setPanel), EditorState.readOnly.of(readOnly)],
        }),
      });
      openSearchPanel(view);
      return () => view.destroy();
    },
    [readOnly],
  );

  return (
    <>
      <div ref={mount} />
      <SearchPanelPortal panel={panel} />
    </>
  );
};

const meta = {
  title: 'ui/react-ui-editor/SearchBar',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: { translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ReadOnly: Story = { args: { readOnly: true } };
