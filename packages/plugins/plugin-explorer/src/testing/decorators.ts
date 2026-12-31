//
// Copyright 2026 DXOS.org
//

import { type Decorator } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { DXN, Obj, Ref, Type } from '@dxos/echo';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { random } from '@dxos/random';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { createObjectFactory } from '@dxos/schema/testing';
import { Organization, Person, Task } from '@dxos/types';

import { surfaces } from '../capabilities/react-surface.ts';

const TYPES = [Organization.Organization, Person.Person, Task.Task];

const FindPeople = Operation.make({
  meta: {
    key: DXN.make('org.example.operation.findPeople'),
    name: 'Find people',
    description: 'Lists the people of an organization.',
  },
  input: Schema.Struct({ organization: Ref.Ref(Organization.Organization) }),
  output: Schema.Struct({ people: Schema.Array(Type.getSchema(Person.Person)) }),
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

const Ping = Operation.make({
  meta: { key: DXN.make('org.example.operation.ping'), name: 'Ping' },
  input: Schema.Void,
  output: Schema.String,
});

const OPERATIONS = OperationHandlerSet.make(
  FindPeople.pipe(Operation.withHandler(() => Effect.succeed({ people: [] }))),
  AssignTask.pipe(Operation.withHandler(() => Effect.succeed({ assigned: true }))),
  Ping.pipe(Operation.withHandler(() => Effect.succeed('pong'))),
);

/**
 * What a story of a space's own article needs: a space of organizations, people and tasks, three operations, two of
 * which name those types, and the plugin's surfaces, which draw the companions.
 */
export const withExplorerSpace = (): Decorator[] => {
  random.seed(7);
  return [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      // The ontology shows the types that plugins contribute, which those given to the client alone are not.
      capabilities: [
        Capability.contribute(AppCapabilities.Schema, TYPES),
        Capability.contribute(Capabilities.OperationHandler, OPERATIONS),
        surfaces,
      ],
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: TYPES,
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              const { defaultSpace } = yield* initializeIdentity(client);
              const objects: unknown[] = yield* Effect.promise(() =>
                createObjectFactory(
                  defaultSpace.db,
                  random,
                )([
                  { type: Organization.Organization, count: 8 },
                  { type: Person.Person, count: 12 },
                  { type: Task.Task, count: 6 },
                ]),
              );
              // The factory joins nothing, and a browser of unjoined objects has nowhere to step to.
              const organizations = objects.filter((object) => Obj.instanceOf(Organization.Organization, object));
              objects
                .filter((object) => Obj.instanceOf(Person.Person, object))
                .forEach((person, index) =>
                  Obj.update(person, (person) => {
                    person.organization = Ref.make(organizations[index % organizations.length]);
                  }),
                );
              yield* Effect.promise(() => defaultSpace.db.flush({ indexes: true }));
            }),
        }),
        PreviewPlugin.make(),
      ],
    }),
  ];
};
