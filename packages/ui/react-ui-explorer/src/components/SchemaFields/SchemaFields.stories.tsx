//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { Organization, Person } from '@dxos/types';

import { translations } from '#translations';

import { ROW_HEIGHT } from '../SchemaBrowser/schema-layout.ts';
import { getTypeFields, toFieldItem } from '../SchemaBrowser/schema-model.ts';
import { SchemaFields, type SchemaFieldsProps } from './SchemaFields.tsx';

const TYPES = [Organization.Organization, Person.Person];

/** The fields of a type of the space, as the schema browser lists them. */
const PERSON = getTypeFields(Person.Person, TYPES).map(toFieldItem);

/** What an operation takes, where a type may be long and a field may be left out. */
const SIGNATURE: SchemaFieldsProps['fields'] = [
  { name: 'organization', type: 'Ref<Organization>' },
  { name: 'role', type: 'string', optional: true },
  { name: 'filter', type: '{ since: string; until: string; tags: string[]; includeArchived: boolean }' },
  { name: 'limit', type: 'number', optional: true },
];

const meta = {
  title: 'ui/react-ui-explorer/SchemaFields',
  component: SchemaFields,
  decorators: [
    // The first decorator is the innermost, so the frame is what holds the list, which takes the frame's whole width.
    (Story) => (
      <div className='w-full p-2' data-testid='story.frame'>
        <Story />
      </div>
    ),
    withTheme(),
    // As wide as a box of the schema's canvas.
    withLayout({ layout: 'column', classNames: 'w-64' }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof SchemaFields>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Rows of one height, as a box on the schema's canvas needs: every row is a line and none is taller. */
export const Default: Story = {
  args: { fields: PERSON, rowHeight: ROW_HEIGHT, onTargetClick: fn() },
};

/** The checks of the default story, kept out of the sidebar. */
export const Spec: Story = {
  ...Default,
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getAllByTestId('schema-fields.field');
    await expect(rows).toHaveLength(PERSON.length);
    for (const row of rows) {
      await expect(row.getBoundingClientRect().height).toBe(ROW_HEIGHT);
    }
    // A ref is named by the type it points at.
    await expect(rows.find((row) => row.textContent?.startsWith('organization'))).toHaveTextContent('Organization');
  },
};

/** The fields that are left out are counted in the last row. */
export const Hidden: Story = {
  args: { fields: PERSON.slice(0, 5), rowHeight: ROW_HEIGHT, hidden: PERSON.length - 5 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('schema-fields.more')).toHaveTextContent(`+${PERSON.length - 5}`);
  },
};

/** An inline shape is the word `object` in its row, and is written out, highlighted, in a tooltip; an optional field is marked. */
export const Signature: Story = {
  args: { fields: SIGNATURE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const frame = canvas.getByTestId('story.frame').getBoundingClientRect();
    const [, role, filter] = canvas.getAllByTestId('schema-fields.field');
    await expect(role).toHaveTextContent('role?');
    await expect(filter).toHaveTextContent(/^filterobject$/);
    await expect(filter.getBoundingClientRect().height).toBe(role.getBoundingClientRect().height);
    await expect(filter.getBoundingClientRect().right).toBeLessThanOrEqual(frame.right);

    // The tooltip is drawn outside the story's root.
    await userEvent.hover(within(filter).getByText('object'));
    const shape = await within(document.body).findByTestId('schema-fields.shape', undefined, { timeout: 5_000 });
    await expect(shape).toHaveTextContent('includeArchived: boolean');

    // Left open, the tooltip would be what a reader of the story sees first.
    await userEvent.unhover(within(filter).getByText('object'));
    await waitFor(() => expect(within(document.body).queryByTestId('schema-fields.shape')).toBeNull(), {
      timeout: 5_000,
    });
  },
};

/** A type that can be gone to is a button, which calls back with its typename. */
export const Navigable: Story = {
  args: { fields: PERSON, rowHeight: ROW_HEIGHT, onTargetClick: fn() },
  play: async ({ args, canvasElement }) => {
    const targets = within(canvasElement).getAllByTestId('schema-fields.target');
    await expect(targets).toHaveLength(PERSON.filter(({ target }) => target !== undefined).length);
    await userEvent.click(targets[0]);
    await expect(args.onTargetClick).toHaveBeenCalledWith('org.dxos.type.organization');
  },
};
