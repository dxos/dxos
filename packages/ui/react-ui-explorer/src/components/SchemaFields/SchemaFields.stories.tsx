//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';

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
  { name: 'organization', type: 'Ref<Organization>', reference: true },
  { name: 'role', type: 'string', optional: true },
  { name: 'filter', type: '{ since: string; until: string; tags: string[]; includeArchived: boolean }' },
  { name: 'limit', type: 'number', optional: true },
];

const meta = {
  title: 'ui/react-ui-explorer/SchemaFields',
  component: SchemaFields,
  decorators: [
    // The first decorator is the innermost, so the frame is what holds the list.
    (Story) => (
      <div className='dx-base-surface m-4 w-72 rounded-md border border-separator' data-testid='story.frame'>
        <Story />
      </div>
    ),
    withTheme(),
    withLayout({ layout: 'column' }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
  args: { classNames: 'p-2' },
} satisfies Meta<typeof SchemaFields>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Rows of one height, as a box on the schema's canvas needs: every row is a line and none is taller. */
export const Default: Story = {
  args: { fields: PERSON, rowHeight: ROW_HEIGHT },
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

/** Without a row height a long type wraps under itself, an optional field is marked, and nothing is cut short. */
export const Signature: Story = {
  args: { fields: SIGNATURE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const frame = canvas.getByTestId('story.frame').getBoundingClientRect();
    const [, role, filter] = canvas.getAllByTestId('schema-fields.field');
    await expect(role).toHaveTextContent('role?');
    await expect(filter.getBoundingClientRect().height).toBeGreaterThan(role.getBoundingClientRect().height);
    await expect(filter.getBoundingClientRect().right).toBeLessThanOrEqual(frame.right);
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
