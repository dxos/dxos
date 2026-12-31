//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';

import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Organization, Person, Task } from '@dxos/types';

import { translations } from '#translations';

import { type SchemaGraphLayer } from '../SchemaBrowser/index.ts';
import { LayerToggle } from './LayerToggle.tsx';
import { OptionPicker } from './OptionPicker.tsx';
import { TypePicker } from './TypePicker.tsx';

const TYPES = [Organization.Organization, Person.Person, Task.Task];

const VIEWS = [
  { value: 'browser', label: 'Browser', icon: 'ph--columns--regular' },
  { value: 'navigator', label: 'Navigator', icon: 'ph--cube--regular' },
  { value: 'force', label: 'Force', icon: 'ph--graph--regular' },
];

/** The pickers as a toolbar holds them: a type, the lines of the schema, and a view. */
const DefaultStory = () => {
  const [typename, setTypename] = useState<string>();
  const [layer, setLayer] = useState<SchemaGraphLayer>('semantic');
  const [view, setView] = useState('browser');
  return (
    <Toolbar.Root>
      <TypePicker classNames='grow' types={TYPES} value={typename} onValueChange={setTypename} />
      <LayerToggle value={layer} onValueChange={setLayer} />
      <OptionPicker fixed items={VIEWS} value={view} onValueChange={setView} label='View' />
    </Toolbar.Root>
  );
};

const meta: Meta = {
  title: 'ui/react-ui-explorer/Pickers',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: { translations },
};

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
