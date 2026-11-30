//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import { DefaultStory, storyMeta } from './Scene3DEditorStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/Scene3DEditor',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** One spaceship (Kenney's Space Kit, CC0), with every tool to try on it. */
export const Default: Story = { args: { exemplar: 'ship', grid: true } };
