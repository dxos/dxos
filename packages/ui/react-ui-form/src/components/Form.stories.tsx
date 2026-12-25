//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Schema from 'effect/Schema';
import React, { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { PropertyMetaAnnotationId } from '@dxos/echo/internal';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import { withTheme } from '@dxos/react-ui/testing';

import { DirectoryAnnotation } from '../annotations.ts';
import { NextJsonLayout, type PaneArgs, nextTranslations, withNextPane } from '../testing/next-pane.tsx';
import { DirectoryPickerProvider } from './DirectoryPickerContext.ts';
import { createSelectField } from './fields/index.ts';
import { Form } from './Form.tsx';
import { SCALAR_VALUES, ScalarSchema, type ScalarValues } from './testing.ts';

const fieldMap = { model: createSelectField({ options: ['opus', 'sonnet', 'haiku'] }) };

type StoryArgs = PaneArgs & { size?: Panel.RootProps['size'] };

/**
 * Same contract as the current Form: schema, values, onValuesChanged, onSave/onCancel, fieldMap, test ids. The values
 * show beside the form, as the current Form stories' `TestLayout` does.
 */
const DefaultStory = ({ size = 'md' }: StoryArgs) => {
  const [values, setValues] = useState<ScalarValues>(SCALAR_VALUES);
  const [saved, setSaved] = useState(false);
  return (
    <NextJsonLayout data={values}>
      <Panel.Root size={size}>
        <Panel.Body asChild>
          <ScrollArea.Root>
            <ScrollArea.Viewport asChild>
              <Layout.Container>
                <Form.Root
                  schema={ScalarSchema}
                  values={values}
                  fieldMap={fieldMap}
                  testId='scalars'
                  onValuesChanged={(next) => setValues((previous) => ({ ...previous, ...next }))}
                  onSave={() => setSaved(true)}
                  onCancel={() => setValues(SCALAR_VALUES)}
                >
                  <Form.Content>
                    <Form.Fields />
                    <Form.ErrorText>{saved ? undefined : 'Not saved yet.'}</Form.ErrorText>
                    <Form.Actions />
                  </Form.Content>
                </Form.Root>
              </Layout.Container>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </Panel.Body>
      </Panel.Root>
    </NextJsonLayout>
  );
};

const meta = {
  title: 'ui/react-ui-form/Form',
  render: DefaultStory,
  decorators: [withTheme(), withNextPane({ width: '64rem', height: '48rem' })],
  parameters: { layout: 'fullscreen', translations: nextTranslations },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** `Form.Viewport scroll width='document'`: the form scrolls at the pane's edge but keeps the reading width. */
export const DocumentWidth: Story = {
  render: () => (
    <Form.Root schema={ScalarSchema} values={SCALAR_VALUES}>
      <Form.Viewport scroll width='document'>
        <Form.Content>
          <Form.Fields />
        </Form.Content>
      </Form.Viewport>
    </Form.Root>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-scope="panel"][data-width="document"]')).not.toBeNull();
  },
};

const OVERRIDES = {
  age: { indeterminate: true },
  active: { indeterminate: true },
  status: { indeterminate: true },
  name: { label: 'Display name' },
};

/**
 * `fieldOverrides`: per-field changes for this use of the form. Indeterminate fields (values several edited objects
 * disagree on) read as unset with a "Mixed" placeholder, and a dimmed switch for a boolean, until edited.
 */
export const FieldOverrides: Story = {
  render: () => (
    <Form.Root
      schema={ScalarSchema}
      values={{ ...SCALAR_VALUES, active: true, status: 'active' }}
      fieldOverrides={OVERRIDES}
    >
      <Form.Content>
        <Form.Fields include={['name', 'age', 'active', 'status']} />
      </Form.Content>
    </Form.Root>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByPlaceholderText('Mixed')).toBeInTheDocument();
    await expect(await canvas.findByText('Display name')).toBeInTheDocument();
    await expect(canvasElement.querySelector('[data-indeterminate]')).not.toBeNull();
  },
};

const ACTION_OVERRIDES = {
  name: {
    action: {
      label: 'Choose name',
      icon: 'ph--folder-open--regular',
      run: async (current: string | undefined) => `${current ?? ''} Lovelace`,
    },
  },
};

const FieldActionStory = () => {
  const [values, setValues] = useState<ScalarValues>(SCALAR_VALUES);
  return (
    <NextJsonLayout data={values}>
      <Form.Root
        schema={ScalarSchema}
        values={values}
        fieldOverrides={ACTION_OVERRIDES}
        onValuesChanged={(next) => setValues((previous) => ({ ...previous, ...next }))}
      >
        <Form.Content>
          <Form.Fields include={['name']} />
        </Form.Content>
      </Form.Root>
    </NextJsonLayout>
  );
};

export const FieldAction: Story = {
  render: () => <FieldActionStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose name' }));
    await waitFor(async () => expect(readValues(canvasElement).name).toEqual('Ada Lovelace'));
  },
};

const DirectorySchema = Schema.Struct({
  folder: Schema.optional(Schema.String.pipe(DirectoryAnnotation.set(true)).annotate({ title: 'Folder' })),
});

const DirectoryStory = ({ pick }: { pick: (current?: string) => Promise<string | undefined> }) => {
  const [values, setValues] = useState<Schema.Schema.Type<typeof DirectorySchema>>({ folder: '/Users/ada' });
  return (
    <DirectoryPickerProvider value={pick}>
      <NextJsonLayout data={values}>
        <Form.Root
          schema={DirectorySchema}
          values={values}
          onValuesChanged={(next) => setValues((previous) => ({ ...previous, ...next }))}
        >
          <Form.Content>
            <Form.Fields />
          </Form.Content>
        </Form.Root>
      </NextJsonLayout>
    </DirectoryPickerProvider>
  );
};

/** `DirectoryAnnotation`: a path that is typed, or chosen in the folder dialog the host provides. */
export const Directory: Story = {
  render: () => <DirectoryStory pick={async (current) => `${current}/engine`} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose folder…' }));
    await waitFor(async () => expect(readValues(canvasElement).folder).toEqual('/Users/ada/engine'));
  },
};

/** A folder dialog that cannot open says so under the field, which can still be typed into. */
export const DirectoryFailed: Story = {
  render: () => (
    <DirectoryStory
      pick={async () => {
        throw new Error('no dialog');
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose folder…' }));
    await expect(await canvas.findByText(/did not work/)).toBeVisible();
    await userEvent.type(canvas.getByRole('textbox'), '/engine');
    await waitFor(() => expect(canvas.queryByText(/did not work/)).toBeNull());
  },
};

/** `Form.Submit` with its own icon, spinning while busy (a send rather than a save). */
export const Submit: Story = {
  render: () => (
    <Form.Root schema={ScalarSchema} values={SCALAR_VALUES} onSave={() => {}}>
      <Form.Content>
        <Form.Submit label='Send' icon='ph--paper-plane-tilt--regular' busy />
      </Form.Content>
    </Form.Root>
  ),
  play: async ({ canvasElement }) => {
    const button = await within(canvasElement).findByRole('button', { name: 'Send' });
    await expect(button.querySelector('svg[data-spin]')).not.toBeNull();
  },
};

const TicketSchema = Schema.Struct({
  state: Schema.optional(
    Schema.Literals(['open', 'closed']).annotate({
      title: 'State',
      [PropertyMetaAnnotationId]: {
        singleSelect: {
          options: [
            { id: 'open', title: 'Open', color: 'sky', icon: 'ph--circle-dashed--regular' },
            { id: 'closed', title: 'Closed', color: 'green', icon: 'ph--check-circle--regular' },
          ],
        },
      },
    }),
  ),
  size: Schema.optional(Schema.Literals(['s', 'm', 'l']).annotate({ title: 'Size' })),
});

type TicketValues = Schema.Schema.Type<typeof TicketSchema>;

const TAG_OVERRIDES = { state: { required: true }, size: { icon: 'ph--ruler--regular' } };

const TagStory = () => {
  const [values, setValues] = useState<TicketValues>({ state: 'open' });
  return (
    <NextJsonLayout data={values}>
      <Form.Root
        schema={TicketSchema}
        values={values}
        layout='tag'
        fieldOverrides={TAG_OVERRIDES}
        onValuesChanged={(next) => setValues(next)}
      >
        <Layout.Flex wrap align='center' gap='xs'>
          <Form.Fields />
        </Layout.Flex>
      </Form.Root>
    </NextJsonLayout>
  );
};

export const Tag: Story = {
  render: () => <TagStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const state = canvas.getByTestId('state');
    const size = canvas.getByTestId('size');

    await expect(state.textContent).toContain('Open');
    await expect(state.querySelector('svg')).not.toBeNull();
    await expect(size.textContent).toContain('Size');
    await expect(size).toHaveAttribute('data-placeholder-shown');
    await expect(size.querySelector('svg')).not.toBeNull();

    await userEvent.click(state);
    await userEvent.click(await body.findByRole('option', { name: 'Closed' }));
    await expect(body.queryByRole('option', { name: 'None' })).toBeNull();
    await waitFor(async () => expect(readValues(canvasElement).state).toEqual('closed'));

    await userEvent.click(size);
    await userEvent.click(await body.findByRole('option', { name: 'm' }));
    await waitFor(async () => expect(readValues(canvasElement).size).toEqual('m'));
    await userEvent.click(size);
    await userEvent.click(await body.findByRole('option', { name: 'None' }));
    await waitFor(async () => expect(readValues(canvasElement).size).toBeUndefined());
  },
};

const readValues = (canvasElement: HTMLElement): Record<string, unknown> =>
  JSON.parse(within(canvasElement).getByTestId('values').textContent ?? '{}');

/** 1. Test: every scalar renderer is a named control that writes the form values, and the contract's test ids work. */
export const Test: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    // 2. Text: typing writes through onValuesChanged.
    const name = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.clear(name);
    await userEvent.type(name, 'Grace');
    await waitFor(() => expect(readValues(canvasElement).name).toBe('Grace'));

    // 3. A cleared required field is invalid once touched; the header carries the error mark.
    await userEvent.clear(name);
    await userEvent.tab();
    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    await userEvent.type(name, 'Grace');
    await waitFor(() => expect(name).not.toHaveAttribute('aria-invalid', 'true'));

    // 4. Number: Ark's spinbutton; ArrowUp steps the integer.
    const age = canvas.getByRole('spinbutton', { name: 'Age' });
    await userEvent.click(age);
    await userEvent.keyboard('{ArrowUp}');
    await waitFor(() => expect(readValues(canvasElement).age).toBe(37));

    // 5. Boolean: a Switch labelled by the field (beside placement).
    await userEvent.click(canvas.getByRole('switch', { name: 'Active' }));
    await waitFor(() => expect(readValues(canvasElement).active).toBe(true));

    // 6. Select over literals, labelled through the Field; the value maps back to the literal.
    await userEvent.click(canvas.getByRole('combobox', { name: 'Status' }));
    await userEvent.click(await body.findByRole('option', { name: 'archived' }));
    await waitFor(() => expect(readValues(canvasElement).status).toBe('archived'));

    // 7. createSelectField from a fieldMap: the renderer owns its row, on Select.
    await userEvent.click(canvas.getByRole('combobox', { name: 'Model' }));
    await userEvent.click(await body.findByRole('option', { name: 'sonnet' }));
    await waitFor(() => expect(readValues(canvasElement).model).toBe('sonnet'));

    // 8. Textarea and password.
    await userEvent.type(canvas.getByRole('textbox', { name: 'Notes' }), 'Hello');
    await userEvent.type(canvas.getByLabelText('Secret'), 'pw');
    await waitFor(() => expect(readValues(canvasElement)).toMatchObject({ notes: 'Hello', secret: 'pw' }));

    // 9. Dates: segmented DateInputs named by their field labels.
    await expect(canvas.getByRole('group', { name: 'Birthday' })).toBeInTheDocument();
    await expect(canvas.getByRole('group', { name: 'Next meeting' })).toBeInTheDocument();
    await expect(canvas.getByRole('group', { name: 'Reminder' })).toBeInTheDocument();

    // 10. Geo point: two labelled coordinates in one standalone row.
    const latitude = canvas.getByRole('spinbutton', { name: 'Latitude' });
    await expect(latitude).toHaveValue(51.5072);
    await expect(canvas.getByRole('spinbutton', { name: 'Longitude' })).toHaveValue(-0.1276);

    // 11. Test ids: form.error until saved; save and cancel buttons; the form's testId on Content.
    await expect(canvas.getByTestId('scalars')).toHaveAttribute('role', 'form');
    await expect(canvas.getByTestId('form.error')).toHaveTextContent('Not saved yet.');
    await expect(canvas.getByTestId('cancel-button')).toBeInTheDocument();
    await userEvent.click(canvas.getByTestId('save-button'));
    await waitFor(() => expect(canvas.queryByTestId('form.error')).toBeNull());

    // 12. Every trailing icon shares one column and one size.
    await expectTrailingColumn(canvasElement);
  },
};

/** Selectors for every trailing icon of a form column, control adornments and row actions alike. */
const TRAILING_ICONS = [
  '.dx-select-trigger [data-part="indicator"] svg',
  '.dx-input-adornment > .dx-button:last-child svg',
  '.dx-field-header > .dx-button svg',
  '[role="option"] > .dx-button:last-child svg',
  '[data-part="legend"] > .dx-button svg',
].join(', ');

/**
 * The trailing icons (select carets, the stepper's last button, the password and calendar toggles, the array header's
 * add, its rows' remove and a nested group's disclosure) are all the size's control icon size and centre on their
 * level's end cell: one column for the form's own rows, and one indent step in for a nested group's legend, whose
 * enclosure indents its end as well as its start (DESIGN follow-up 60).
 */
const expectTrailingColumn = async (canvasElement: HTMLElement) => {
  const form = canvasElement.querySelector<HTMLElement>('[role="form"]')!;
  const icons = [...form.querySelectorAll<SVGElement>(TRAILING_ICONS)];
  // Status and Model carets, Age stepper, Secret toggle, Birthday and Next meeting calendars, Tags add and remove,
  // and the Address disclosure.
  await expect(icons).toHaveLength(9);
  const probe = canvasElement.ownerDocument.createElement('span');
  probe.style.display = 'block';
  probe.style.width = 'var(--dx-control-icon)';
  form.appendChild(probe);
  const iconSize = probe.getBoundingClientRect().width;
  probe.remove();
  const centre = (icon: SVGElement) => {
    const box = icon.getBoundingClientRect();
    return box.left + box.width / 2;
  };
  // A nested group's end column is the form's, less the group's end border and padding.
  const inset = (icon: SVGElement) => {
    const group = icon.closest<HTMLElement>('[data-inset]');
    const style = group && getComputedStyle(group);
    return style ? parseFloat(style.borderRightWidth) + parseFloat(style.paddingRight) : 0;
  };
  const column = centre(icons[0]);
  for (const icon of icons) {
    await expect(centre(icon) + inset(icon)).toBeCloseTo(column, 0);
    await expect(icon.getBoundingClientRect().width).toBeCloseTo(iconSize, 0);
  }
};

/** 1. The trailing column at the other sizes. */
const trailingColumnAt = (size: NonNullable<StoryArgs['size']>): Story => ({
  args: { size },
  play: async ({ canvasElement }) => {
    await expectTrailingColumn(canvasElement);
  },
});

export const TestXs = trailingColumnAt('xs');
export const TestSm = trailingColumnAt('sm');
export const TestLg = trailingColumnAt('lg');
export const TestXl = trailingColumnAt('xl');
