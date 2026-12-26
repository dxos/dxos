//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';

import { DirectoryPickerProvider } from '@dxos/react-ui-form';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { SessionProperties, type SessionPropertiesProps } from './SessionProperties.tsx';

const pick = async () => '/Users/me/code/picked';

const DefaultStory = ({ folder: initial, ...props }: SessionPropertiesProps) => {
  const [folder, setFolder] = useState(initial);
  return (
    <DirectoryPickerProvider value={pick}>
      <SessionProperties {...props} folder={folder} onFolderChange={setFolder} />
    </DirectoryPickerProvider>
  );
};

const meta = {
  title: 'plugins/plugin-assistant/components/SessionProperties',
  component: SessionProperties,
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: { translations },
} satisfies Meta<typeof SessionProperties>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { folder: '/Users/me/code/worktree' } };

export const ProjectFolder: Story = { args: { defaultFolder: '/Users/me/code/project' } };
