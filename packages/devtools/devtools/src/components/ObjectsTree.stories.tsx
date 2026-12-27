//
// Copyright 2025 DXOS.org
//
import '@dxos-theme';

import { type Decorator, type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import React, { useState } from 'react';

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Annotation, Database, DXN, type Entity, Feed, Filter, Obj, Ref, Relation, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { random } from '@dxos/random';
import { useQuery } from '@dxos/react-client/echo';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { TestSchema } from '@dxos/schema/testing';

import { DevtoolsContextProvider } from '../hooks/index.ts';
import { ObjectsTree } from './ObjectsTree.tsx';
import { PropertyTree } from './PropertyTree/index.ts';

random.seed(1);

const withDevtoolsContext: Decorator = (Story) => (
  <DevtoolsContextProvider>
    <Story />
  </DevtoolsContextProvider>
);

const WorksAt = Type.makeRelation(DXN.make('com.example.story.worksAt', '0.1.0'))({
  source: TestSchema.Person,
  target: TestSchema.Organization,
})(
  Schema.Struct({
    role: Schema.optional(Schema.String),
  }),
);

const ObjectsPanelStory = () => {
  const { space } = useClientStory();
  if (!space) {
    return <div>No space</div>;
  }
  return <ObjectsTree db={space.db} />;
};

/** Shaped like a chat: a channel, the feed that holds its messages, and people who are replied to by reference. */
const Channel = Type.makeObject(DXN.make('com.example.story.channel', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    feed: Ref.Ref(Feed.Feed),
    members: Schema.Array(Ref.Ref(TestSchema.Person)),
  }).pipe(
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--hash--regular', hue: 'indigo' }),
  ),
);

const Message = Type.makeObject(DXN.make('com.example.story.message', '0.1.0'))(
  Schema.Struct({
    sender: Ref.Ref(TestSchema.Person),
    blocks: Schema.Array(Schema.Struct({ _tag: Schema.Literal('text'), text: Schema.String })),
  }).pipe(Annotation.IconAnnotation.set({ icon: 'ph--note--regular', hue: 'rose' })),
);

const roles = ['Engineer', 'Designer', 'Manager', 'Director', 'Analyst'];

const meta = {
  title: 'devtools/devtools/ObjectsTree',
  render: ObjectsPanelStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'column', classNames: 'w-[30rem]' }),
    withDevtoolsContext,
    withClientProvider({
      createIdentity: true,
      createSpace: true,
      types: [
        TestSchema.Organization,
        TestSchema.Person,
        TestSchema.Project,
        Operation.PersistentOperation,
        Trigger.Trigger,
        WorksAt,
        Feed.Feed,
        Channel,
        Message,
      ],
      onCreateSpace: async ({ space }) => {
        const organizations = Array.from({ length: 5 }, () =>
          space.db.add(
            Obj.make(TestSchema.Organization, {
              name: random.company.name(),
              website: random.internet.url(),
            }),
          ),
        );

        const persons = Array.from({ length: 10 }, () =>
          space.db.add(
            Obj.make(TestSchema.Person, {
              name: random.person.fullName(),
              email: random.internet.email(),
            }),
          ),
        );

        const projects = Array.from({ length: 3 }, () =>
          space.db.add(
            Obj.make(TestSchema.Project, {
              name: random.commerce.productName(),
            }),
          ),
        );
        space.db.remove(projects[0]);

        const functions = Array.from({ length: 3 }, (_, index) =>
          space.db.add(
            Obj.make(Operation.PersistentOperation, {
              [Obj.Meta]: { version: '0.1.0' },
              name: `function-${index}`,
              description: random.lorem.sentence(),
            }),
          ),
        );

        // Triggers parented to their corresponding function.
        functions.forEach((fn) => {
          space.db.add(
            Obj.make(Trigger.Trigger, {
              [Obj.Parent]: fn,
              enabled: random.datatype.boolean(),
              spec: Trigger.specTimer('0 0 * * *'),
            }),
          );
        });

        // Additional child objects parented to projects.
        projects.forEach((project) => {
          Array.from({ length: 2 }, () =>
            space.db.add(
              Obj.make(TestSchema.Person, {
                [Obj.Parent]: project,
                name: random.person.fullName(),
                email: random.internet.email(),
              }),
            ),
          );
        });

        // Relations: persons employed at organizations.
        persons.forEach((person) => {
          const org = random.helpers.arrayElement(organizations);
          space.db.add(
            Relation.make(WorksAt, {
              [Relation.Source]: person,
              [Relation.Target]: org,
              role: random.helpers.arrayElement(roles),
            }),
          );
        });

        const feed = space.db.add(Feed.make({ name: 'general' }));
        const members = persons.slice(0, 2);
        const channel = space.db.add(
          Obj.make(Channel, {
            name: 'General',
            feed: Ref.make(feed),
            members: members.map((person) => Ref.make(person)),
          }),
        );
        Obj.setParent(feed, channel);
        await space.db.flush();
        await EffectEx.runPromise(
          Feed.append(
            feed,
            ['Is the demo still on for Friday?', 'Yes, at noon.', 'Great, I will bring the slides.'].map(
              (text, index) =>
                Obj.make(Message, { sender: Ref.make(members[index % 2]), blocks: [{ _tag: 'text', text }] }),
            ),
          ).pipe(Effect.provide(Database.layer(space.db))),
        );
        await space.db.flush();
      },
    }),
  ],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithTree: Story = {
  render: () => {
    const { space } = useClientStory();
    if (!space) {
      return <div>No space</div>;
    }
    return (
      <div className='dx-expand overflow-hidden text-fg'>
        <ObjectsTree db={space.db} />
      </div>
    );
  },
};

export const WithDetails: Story = {
  render: () => {
    const { space } = useClientStory();
    if (!space) {
      return <div>No space</div>;
    }
    const [selectedObject, setSelectedObject] = useState<Entity.Snapshot | null>(null);
    return (
      <div className='dx-expand overflow-hidden grid grid-rows-[1fr_1fr]'>
        <ObjectsTree db={space.db} onSelect={setSelectedObject} />
        <div className='border-separator! border-s border-t'>
          {selectedObject && <PropertyTree value={selectedObject} db={space.db} />}
        </div>
      </div>
    );
  },
};

/** One object as the root, as the debug panel shows it. */
export const Chat: Story = {
  render: () => {
    const { space } = useClientStory();
    const [channel] = useQuery(space?.db, Filter.type(Channel));
    return space && channel ? <ObjectsTree db={space.db} root={channel} /> : <div>No channel</div>;
  },
};
