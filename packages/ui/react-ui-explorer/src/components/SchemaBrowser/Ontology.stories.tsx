//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Schema from 'effect/Schema';
import React, { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Operation from '@dxos/compute/Operation';
import { DXN, Ref, Type } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { random } from '@dxos/random';
import { type Space } from '@dxos/react-client/echo';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import * as Status from '@dxos/react-ui/Status';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { Organization, Person, Task } from '@dxos/types';

import { translations } from '#translations';

import { SourceLayout, type SourceTab } from '../../testing/index.ts';
import { shortTypename } from '../../util/index.ts';
import { ObjectBrowser, createDatabaseSource } from '../ObjectBrowser/index.ts';
import { OperationList } from '../OperationList/index.ts';
import { type OperationSignature, getTypeOperations } from './schema-operations.ts';

const TYPES = [Organization.Organization, Person.Person, Task.Task];

const PERSON = Type.getTypename(Person.Person);

const person = Type.getSchema(Person.Person);

const FindPeople = Operation.make({
  meta: {
    key: DXN.make('org.example.operation.findPeople'),
    name: 'Find people',
    description: 'Lists the people of an organization.',
  },
  input: Schema.Struct({ organization: Ref.Ref(Organization.Organization), role: Schema.optional(Schema.String) }),
  output: Schema.Struct({ people: Schema.Array(person) }),
});

const AssignTask = Operation.make({
  meta: {
    key: DXN.make('org.example.operation.assignTask'),
    name: 'Assign task',
    description: 'Gives a task to a person.',
  },
  input: Schema.Struct({ task: Ref.Ref(Task.Task), assignee: Ref.Ref(Person.Person) }),
  output: Schema.Struct({ assigned: Schema.Boolean }),
});

const Enrich = Operation.make({
  meta: {
    key: DXN.make('org.example.operation.enrich'),
    name: 'Enrich',
    description: 'Fills in what is known of an organization.',
  },
  input: Schema.Struct({ organization: Ref.Ref(Organization.Organization) }),
  output: Schema.Struct({ organization: Type.getSchema(Organization.Organization) }),
});

/** The kinetic layer: what can be done with the types, each by the plugin that would contribute it. */
const OPERATIONS: OperationSignature[] = [
  { ...FindPeople, plugin: 'Contacts' },
  { ...AssignTask, plugin: 'Tasks' },
  { ...Enrich, plugin: 'Research' },
];

const seed = async ({ db }: Space) => {
  random.seed(7);
  const organizations = Array.from({ length: 4 }, () => db.add(Organization.make({ name: random.company.name() })));
  const people = organizations.flatMap((organization) =>
    Array.from({ length: 3 }, () =>
      db.add(Person.make({ fullName: random.person.fullName(), organization: Ref.make(organization) })),
    ),
  );
  people.slice(0, 5).forEach((assignee, index) => {
    db.add(Task.make({ title: `Task ${index}`, assignee: { contact: Ref.make(assignee) } }));
  });
  await db.flush({ indexes: true, secondaryIndexes: true });
};

/** What a companion shows until a type is chosen. */
const Unselected = () => (
  <Status.Empty classNames='h-full' data-testid='ontology.unselected'>
    Select a type
  </Status.Empty>
);

/** The ontology as the article shows it, and beside it the objects and the operations of the type that is chosen. */
const DefaultStory = () => {
  const { space } = useClientStory();
  const source = useMemo(() => space && createDatabaseSource(space.db, TYPES), [space]);
  const [selected, setSelected] = useState<string>();
  const operations = useMemo(() => (selected ? getTypeOperations(selected, OPERATIONS) : []), [selected]);
  const companions = useMemo<SourceTab[]>(
    () =>
      source
        ? [
            {
              value: 'database',
              label: 'Database',
              content: selected ? (
                <ObjectBrowser classNames='h-full' layout='column' source={source} typename={selected} />
              ) : (
                <Unselected />
              ),
            },
            {
              value: 'operations',
              label: 'Operations',
              content: selected ? (
                <OperationList title={shortTypename(selected)} operations={operations} />
              ) : (
                <Unselected />
              ),
            },
          ]
        : [],
    [source, selected, operations],
  );
  if (!source) {
    return <Loading data={{ space: !!space }} />;
  }

  return (
    <SourceLayout
      source={source}
      types={TYPES}
      defaultView='schema'
      selected={selected}
      onSelect={setSelected}
      companions={companions}
      defaultCompanion='operations'
    />
  );
};

const meta: Meta = {
  title: 'ui/react-ui-explorer/Ontology',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withClientProvider({
      createIdentity: true,
      createSpace: true,
      types: TYPES,
      onCreateSpace: ({ space }) => seed(space),
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

const LOAD = { timeout: 20_000 };

export const Default: Story = {};

/**
 * A type chosen in the ontology lists its operations in one companion, where one of them shows what it takes and
 * gives, and its objects in the other.
 */
export const Operations: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('ontology.unselected', undefined, LOAD);
    const box = await waitFor(() => {
      const box = canvasElement.querySelector<HTMLElement>(`[data-typename="${PERSON}"]`);
      invariant(box, 'no box for Person');
      return box;
    }, LOAD);
    await userEvent.click(box);
    const items = await canvas.findAllByTestId('operation-list.item', undefined, LOAD);
    // Person is given by Find people and taken by Assign task; Enrich names no person.
    await expect(items).toHaveLength(2);
    await userEvent.click(items[0]);
    await canvas.findByTestId('operation-detail', undefined, LOAD);

    await userEvent.click(canvas.getByTestId('source-layout.companion.database'));
    const pane = within(canvas.getByTestId('source-layout.companions'));
    await waitFor(() => expect(pane.getByTestId('object-browser.type')).toHaveTextContent('Person'), LOAD);
  },
};
