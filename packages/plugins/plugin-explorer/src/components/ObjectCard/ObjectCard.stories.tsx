//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Schema from 'effect/Schema';
import React, { useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { Annotation, DXN, Obj, Ref, Type } from '@dxos/echo';
import { Order, OrderItem, Product, Work } from '@dxos/echo-orm/testing';
import { Flex } from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { File, Milestone, Organization, Person, Task } from '@dxos/types';

import { translations } from '#translations';

import { ObjectCard, type ObjectCardProps } from './ObjectCard.tsx';

/** Holds refs in every way a type can: in a list, in a map, in a list of structs and in a struct. */
class Production extends Type.makeObject<Production>(DXN.make('com.example.type.production', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    openedAt: Schema.String,
    sources: Schema.Array(Ref.Ref(Work)),
    castByRole: Schema.Record(Schema.String, Ref.Ref(Person.Person)),
    crew: Schema.Array(Schema.Struct({ job: Schema.String, person: Ref.Ref(Person.Person) })),
    venue: Schema.Struct({ hall: Schema.String, owner: Ref.Ref(Organization.Organization) }),
    understudies: Schema.optional(Schema.Record(Schema.String, Ref.Ref(Person.Person))),
  }).pipe(Annotation.IconAnnotation.set({ icon: 'ph--mask-happy--regular', hue: 'rose' })),
) {}

const TYPES = [
  Order,
  OrderItem,
  Product,
  Work,
  File.File,
  Milestone.Milestone,
  Organization.Organization,
  Person.Person,
  Task.Task,
];

const organization = Obj.make(Organization.Organization, {
  name: 'Analytical Engines',
  description:
    'Designs and builds general-purpose mechanical computers, with a mill, a store and a printer, for governments and observatories that need tables they can trust.',
  status: 'active',
  website: 'https://analytical-engines.example.com',
});

const person = Obj.make(Person.Person, {
  fullName: 'Ada Lovelace',
  jobTitle: 'Principal Mathematician',
  department: 'Research',
  emails: [{ label: 'work', value: 'ada.lovelace@analytical-engines.example.com' }],
  birthday: '1815-12-10',
  organization: Ref.make(organization),
});

const colleague = Obj.make(Person.Person, { fullName: 'Charles Babbage' });

const work = Obj.make(Work, {
  title: 'Sketch of the Analytical Engine, with notes by the translator',
  year: 1843,
  citations: 1207,
  authors: [Ref.make(person), Ref.make(colleague)],
});

// The rows a mount maps carry the key of their row, which is all that names an order.
const order = Obj.make(Order, {
  [Obj.Meta]: { keys: [{ source: 'sales', id: 'orders/SO-000007' }] },
  total: 412_50,
  placedAt: '2025-03-04T09:30:00.000Z',
  state: 'paid',
  contact: Ref.make(person),
});

const product = Obj.make(Product, { label: 'Brass Gear Wheel', price: 137_50 });

const nextOrder = Obj.make(Order, {
  [Obj.Meta]: { keys: [{ source: 'sales', id: 'orders/SO-000008' }] },
  total: 96_00,
  placedAt: '2025-03-06T15:45:00.000Z',
  state: 'open',
});

const item = Obj.make(OrderItem, {
  [Obj.Meta]: { keys: [{ source: 'sales', id: 'order_items/112' }] },
  order: Ref.make(order),
  product: Ref.make(product),
  quantity: 3,
  unitPrice: 137_50,
});

const production = Obj.make(Production, {
  name: 'The Difference Engine',
  openedAt: '2025-06-01T19:30:00.000Z',
  sources: [Ref.make(work)],
  castByRole: { ada: Ref.make(person), charles: Ref.make(colleague) },
  crew: [
    { job: 'director', person: Ref.make(colleague) },
    { job: 'lighting', person: Ref.make(person) },
  ],
  venue: { hall: 'Main Hall', owner: Ref.make(organization) },
});

const milestone = Obj.make(Milestone.Milestone, { name: 'First run' });

const task = Task.make({
  title: 'Punch the cards for the Bernoulli program',
  status: 'started',
  priority: 'high',
  estimate: 'l',
  milestone: Ref.make(milestone),
  dependsOn: [
    Ref.make(Task.make({ title: 'Check the table of operations' })),
    Ref.make(Task.make({ title: 'Order card stock' })),
  ],
});

/** Holds the selection, as the column around a card will. */
const DefaultStory = ({ selectedRef: initialRef, onRefSelect, ...props }: ObjectCardProps) => {
  const [selectedRef, setSelectedRef] = useState(initialRef);
  return (
    <Flex column gap='md' classNames='w-80 p-2'>
      <ObjectCard
        {...props}
        selectedRef={selectedRef}
        onRefSelect={(path) => {
          setSelectedRef((current) => (current === path ? undefined : path));
          onRefSelect?.(path);
        }}
      />
      <p className='text-sm text-fg-muted' data-testid='readout'>
        Selected ref: {selectedRef ?? 'none'}
      </p>
    </Flex>
  );
};

const LIST: ObjectCardProps[] = [
  { object: person, refLabels: { organization: 'Analytical Engines' } },
  { object: organization },
  { object: task, refLabels: { milestone: 'First run' } },
  { object: work },
  { object: order, refLabels: { contact: 'Ada Lovelace' } },
  { object: nextOrder },
  { object: item, refLabels: { product: 'Brass Gear Wheel' } },
  { object: product },
];

const TypesStory = () => {
  const [current, setCurrent] = useState<string | undefined>(organization.id);
  const [ref, setRef] = useState<{ id: string; path: string }>();
  return (
    <ScrollArea.Root orientation='vertical' classNames='w-80 h-dvh'>
      <ScrollArea.Viewport classNames='p-2 space-y-2'>
        {LIST.map(({ object, ...props }) => (
          <ObjectCard
            key={object.id}
            {...props}
            object={object}
            types={TYPES}
            selected={object.id === current}
            selectedRef={ref?.id === object.id ? ref.path : undefined}
            onSelect={() => {
              setCurrent(object.id === current && ref === undefined ? undefined : object.id);
              setRef(undefined);
            }}
            onRefSelect={(path) => {
              const isSelected = ref?.id === object.id && ref.path === path;
              setCurrent(isSelected ? undefined : object.id);
              setRef(isSelected ? undefined : { id: object.id, path });
            }}
          />
        ))}
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};

// Storybook copies `args`, which a live object refuses, so each story passes its object in `render`.
const meta: Meta<typeof ObjectCard> = {
  title: 'plugins/plugin-explorer/components/ObjectCard',
  component: ObjectCard,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'centered' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
  args: {
    onRefSelect: fn(),
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: ({ onRefSelect }) => (
    <DefaultStory
      object={person}
      types={TYPES}
      refLabels={{ organization: 'Analytical Engines' }}
      onRefSelect={onRefSelect}
    />
  ),
};

/** Refs to one object and to many, set and unset. */
export const Refs: Story = {
  render: ({ onRefSelect }) => (
    <DefaultStory
      object={task}
      types={TYPES}
      refLabels={{ milestone: 'First run' }}
      selectedRef='milestone'
      onRefSelect={onRefSelect}
    />
  ),
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const dependsOn = await canvas.findByRole('option', { name: /Depends On/ });
    await expect(dependsOn).toHaveAttribute('aria-selected', 'false');
    await userEvent.click(dependsOn);
    await waitFor(() => expect(dependsOn).toHaveAttribute('aria-selected', 'true'));
    await expect(canvas.getAllByRole('option', { selected: true })).toHaveLength(1);
    await expect(args.onRefSelect).toHaveBeenCalledWith('dependsOn');
    await expect(canvas.getByTestId('readout')).toHaveTextContent('dependsOn');

    // An unset ref leads nowhere, so the keys pass over it to the next one that is set.
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(canvas.getByTestId('readout')).toHaveTextContent('milestone'));
  },
};

/** Refs held in a list, in a map, in a list of structs, in a struct, and in a map that is not set. */
export const Collections: Story = {
  render: ({ onRefSelect }) => (
    <DefaultStory
      object={production}
      types={TYPES}
      refLabels={{ 'venue.owner': 'Analytical Engines' }}
      onRefSelect={onRefSelect}
    />
  ),
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const cast = await canvas.findByRole('option', { name: /Cast By Role/ });
    await expect(cast).toHaveTextContent('Person 2');
    await userEvent.click(cast);
    await waitFor(() => expect(canvas.getByTestId('readout')).toHaveTextContent('castByRole'));
    await expect(args.onRefSelect).toHaveBeenCalledWith('castByRole');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(canvas.getByTestId('readout')).toHaveTextContent('crew.person'));
    await expect(canvas.getByRole('option', { name: /Understudies/ })).toHaveAttribute('aria-disabled', 'true');
  },
};

/** Cards of several types in a column, one of them selected. */
export const Types: Story = {
  render: () => <TypesStory />,
};
