//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as ProcessManagerPlugin from '@dxos/app-framework/ProcessManagerPlugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import { Form } from '@dxos/react-ui-form';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { TestAccountField } from './TestAccountField.tsx';

const DefaultStory = () => (
  <Form.Root variant='settings'>
    <Form.Viewport scroll>
      <Form.Content>
        <Form.FieldSet label='Account'>
          <TestAccountField />
        </Form.FieldSet>
      </Form.Content>
    </Form.Viewport>
  </Form.Root>
);

const meta = {
  title: 'plugins/plugin-debug/containers/TestAccountField',
  component: TestAccountField,
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({ plugins: [ProcessManagerPlugin.make()] }),
  ],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof TestAccountField>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Presentational: creating an account needs a client, an identity and an EDGE service that allows it. */
export const Default: Story = {};
