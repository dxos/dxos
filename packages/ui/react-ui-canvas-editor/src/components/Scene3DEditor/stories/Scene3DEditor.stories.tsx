//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import { DefaultStory, storyMeta } from './Scene3DEditorStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/3d/Scene3DEditor',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Six spaceships (Quaternius's Ultimate Spaceships pack, CC0), with every tool to try on them. */
export const Default: Story = { args: { exemplar: 'ship', grid: true } };
