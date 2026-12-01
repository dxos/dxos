//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { RunOutput } from './RunOutput.tsx';

const meta = {
  title: 'plugins/plugin-script/components/RunOutput',
  component: RunOutput,
  decorators: [withTheme(), withLayout({ classNames: 'w-document-max-width' })],
  parameters: {
    layout: 'centered',
    translations,
  },
} satisfies Meta<typeof RunOutput>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    output: 'Alice Park -> 3\nBob Okafor -> 2\nCarol Diaz -> 1\n{\n  "updated": 3\n}',
    onClear: () => {},
  },
};

export const Failed: Story = {
  args: {
    output: "Error: Scripts cannot import 'node:fs'.",
    failed: true,
    onClear: () => {},
  },
};

export const Empty: Story = {
  args: {
    output: '',
  },
};
