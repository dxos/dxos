//
// Copyright 2023 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo } from 'react';

import { type Obj } from '@dxos/echo';
import { random } from '@dxos/random';
import { Tree, type TreeComponentProps } from '@dxos/react-ui-graph';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';

import { createTree } from '../../testing/index.ts';
import { getNodeFillForObject } from '../../util/index.ts';
import { treeTypeToTreeNode } from './types/index.ts';

random.seed(1);

type StoryArgs = Pick<TreeComponentProps, 'variant'>;

const DefaultStory = ({ variant }: StoryArgs) => {
  const data = useMemo(() => treeTypeToTreeNode(createTree([3, [2, 4], [1, 3]]).tree), []);
  // Inject the ECHO-aware leaf fill (radial/edge variants) now that the renderer is domain-agnostic.
  // Boundary cast: the generic node `data` is an ECHO object here (the renderer carries it opaquely).
  const slots = useMemo(
    () => ({ nodeFill: (data: unknown) => getNodeFillForObject(data as Obj.Unknown | undefined) }),
    [],
  );
  if (!data) {
    return <Loading />;
  }

  return <Tree data={data} variant={variant} slots={slots} />;
};

const meta: Meta<StoryArgs> = {
  title: 'ui/react-ui-explorer/Tree',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;

type Story = StoryObj<StoryArgs>;

export const Default: Story = {
  args: {
    variant: 'tidy',
  },
};

export const Tidy: Story = {
  args: {
    variant: 'tidy',
  },
};

export const Radial: Story = {
  args: {
    variant: 'radial',
  },
};

export const Edge: Story = {
  args: {
    variant: 'edge',
  },
};
