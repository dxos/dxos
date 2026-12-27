//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Schema from 'effect/Schema';
import React, { useRef, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { DXN, Filter, JsonSchema, Obj, Query, Type, type View } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { Format } from '@dxos/echo/Format';
import * as SchemaEx from '@dxos/effect/SchemaEx';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import { withTheme } from '@dxos/react-ui/testing';
import * as Typography from '@dxos/react-ui/Typography';
import { type ProjectionModel, ViewModel } from '@dxos/schema';
import { Organization } from '@dxos/types';

import { type PaneArgs, nextTranslations, withNextPane } from '../testing/next-pane.tsx';
import { ViewEditor, type ViewEditorProps } from './ViewEditor.tsx';

const TestSchema = Schema.Struct({
  name: Schema.String,
  email: Format.Email,
  salary: Format.Currency(),
}).pipe(Type.makeObject(DXN.make('com.example.type.test', '0.1.0')));

type StoryArgs = PaneArgs & Pick<ViewEditorProps, 'mode' | 'readonly'> & { system?: boolean; noFields?: boolean };

/** A view over a database type (editable schema), or with `system` over a static one (read-only schema). */
const DefaultStory = ({ system, noFields, mode, readonly }: StoryArgs) => {
  const { space } = useClientStory();
  const [type, setType] = useState<Type.AnyEntity>();
  const [view, setView] = useState<View.View>();
  const projectionRef = useRef<ProjectionModel>(null);
  Hooks.useAsyncEffect(async () => {
    if (!space) {
      return;
    }

    const type = system ? Organization.Organization : await space.db.addType(TestSchema);
    const schema = system ? Organization.Organization : TestSchema;
    // An updater: a type is a class, which `setType` would otherwise call as one.
    setType(() => type);
    const view = ViewModel.make({
      name: 'Test',
      query: Query.select(Filter.type(schema)),
      jsonSchema: JsonSchema.toJsonSchema(schema),
    });
    if (noFields) {
      Obj.update(view, (view) => {
        view.projection.fields = [];
      });
    }
    setView(view);
  }, [space, system, noFields]);

  const [snapshot] = useObject(view);
  if (!type || !view) {
    return <></>;
  }

  return (
    <Panel.Root size='sm'>
      <Panel.Body asChild>
        <ScrollArea.Root>
          <ScrollArea.Viewport asChild>
            <Layout.Container>
              <ViewEditor
                ref={projectionRef}
                type={type}
                view={view}
                mode={mode}
                readonly={readonly}
                types={[]}
                tags={[]}
                registry={space?.db.graph.registry}
                db={space?.db}
                onDelete={(fieldId) => projectionRef.current?.deleteFieldProjection(fieldId)}
              />
            </Layout.Container>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
      <Panel.Footer>
        {noFields && (
          <Button.Root
            label='Add a field elsewhere'
            onClick={() =>
              Obj.update(view, (view) => {
                view.projection.fields = [{ id: 'name', path: SchemaEx.JsonPath.make('name') }];
              })
            }
          />
        )}
        <Typography.Text truncate data-testid='fields'>
          {JSON.stringify(
            snapshot?.projection.fields.map((field) => (field.visible === false ? `-${field.path}` : field.path)),
          )}
        </Typography.Text>
      </Panel.Footer>
    </Panel.Root>
  );
};

const meta = {
  title: 'ui/react-ui-form/ViewEditor',
  render: DefaultStory,
  decorators: [withTheme(), withNextPane({ height: '40rem' }), withClientProvider({ createSpace: true })],
  parameters: { layout: 'fullscreen', translations: nextTranslations },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const System: Story = { args: { system: true } };

const readFields = (canvasElement: HTMLElement): string[] =>
  JSON.parse(within(canvasElement).getByTestId('fields').textContent || '[]');

/** 1. Test: the fields list hides, shows, reorders, deletes and adds field projections. */
export const Test: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // 2. A database type's schema is editable, so no banner; each projection is a row of the Fields listbox.
    const list = await canvas.findByRole('listbox', { name: 'Fields' }, { timeout: 15_000 });
    await expect(canvas.queryByRole('alert')).toBeNull();
    await expect(within(list).getAllByRole('option')).toHaveLength(3);
    await expect(readFields(canvasElement)).toEqual(['name', 'email', 'salary']);

    // 3. The eye toggle hides a field (its path in the description tone) and shows it again.
    await userEvent.click(within(list).getAllByTestId('hide-field-button')[1]);
    await waitFor(() => expect(readFields(canvasElement)).toContain('-email'));
    await userEvent.click(within(list).getByTestId('show-field-button'));
    await waitFor(() => expect(readFields(canvasElement)).toEqual(['name', 'email', 'salary']));

    // 4. Alt+ArrowDown on a handle moves the field down.
    within(list).getAllByRole('button', { name: 'Drag to rearrange' })[0].focus();
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await waitFor(() => expect(readFields(canvasElement)).toEqual(['email', 'name', 'salary']));

    // 5. Delete removes a projection; add creates one and opens its FieldEditor.
    await userEvent.click(within(list).getAllByTestId('field.delete')[2]);
    await waitFor(() => expect(readFields(canvasElement)).toEqual(['email', 'name']));
    await userEvent.click(canvas.getByRole('button', { name: 'Add property' }));
    await waitFor(() => expect(within(list).getAllByRole('option')).toHaveLength(3));
    await expect(await canvas.findByRole('combobox', { name: 'Format' })).toBeVisible();
  },
};

/** 1. TestSystem: a static type's schema is read-only, which a banner announces and the rows' delete reflects. */
export const TestSystem: Story = {
  args: { system: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const banner = await canvas.findByRole('alert', {}, { timeout: 15_000 });
    await expect(banner).toBeVisible();
    const list = canvas.getByRole('listbox', { name: 'Fields' });
    for (const remove of within(list).getAllByTestId('field.delete')) {
      await expect(remove).toBeDisabled();
    }
  },
};

/** 1. TestReadonly: the query's own pickers are disabled with the rest of the form. */
export const TestReadonly: Story = {
  args: { mode: 'tag', readonly: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('listbox', { name: 'Fields' }, { timeout: 15_000 });
    const pickers = canvas.getAllByRole('combobox');
    await expect(pickers.length).toBeGreaterThanOrEqual(2);
    for (const picker of pickers) {
      await expect(picker).toBeDisabled();
    }
  },
};

/** 1. TestLateFields: a view that listed no fields shows them once they are added from elsewhere. */
export const TestLateFields: Story = {
  args: { system: true, noFields: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const add = await canvas.findByRole('button', { name: 'Add a field elsewhere' }, { timeout: 15_000 });
    await expect(canvas.queryByRole('listbox', { name: 'Fields' })).toBeNull();
    await userEvent.click(add);
    const list = await canvas.findByRole('listbox', { name: 'Fields' });
    await expect(within(list).getAllByRole('option')).toHaveLength(1);
  },
};
