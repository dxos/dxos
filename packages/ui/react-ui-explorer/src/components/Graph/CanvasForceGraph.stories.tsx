//
// Copyright 2023 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useEffect, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import { withPluginManager } from '@dxos/app-framework/testing';
import { type Database, View } from '@dxos/echo';
import { ClientPlugin } from '@dxos/plugin-client/testing';
import { initializeIdentity } from '@dxos/plugin-client/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import { random } from '@dxos/random';
import { useSpaces } from '@dxos/react-client/echo';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { SpaceGraphModel } from '@dxos/schema';
import { type ValueGenerator, createObjectFactory, createRelationFactory } from '@dxos/schema/testing';
import { HasRelationship, Organization, Person, Pipeline } from '@dxos/types';

import { CanvasForceGraph } from './CanvasForceGraph.tsx';

const generator = random as any as ValueGenerator;

random.seed(1);

/** The graph of the story's space, read with the registry of the story's plugin manager. */
const useStoryModel = (db: Database.Database | undefined): SpaceGraphModel | undefined => {
  const registry = Hooks.useCapability(Capabilities.AtomRegistry);
  const [model, setModel] = useState<SpaceGraphModel>();
  useEffect(() => {
    if (!db) {
      return;
    }
    const next = new SpaceGraphModel({ registry });
    void next.open(db);
    setModel(next);
    return () => {
      setModel(undefined);
      void next.close();
    };
  }, [db, registry]);

  return model;
};

const DefaultStory = () => {
  const [space] = useSpaces();
  const model = useStoryModel(space?.db);
  if (!space || !model) {
    return <Loading data={{ space: !!space, model: !!model }} />;
  }

  return <CanvasForceGraph model={model} />;
};

const meta = {
  title: 'ui/react-ui-explorer/CanvasForceGraph',
  component: CanvasForceGraph,
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [
            View.View,
            HasRelationship.HasRelationship,
            Organization.Organization,
            Pipeline.Pipeline,
            Person.Person,
          ],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              const { defaultSpace } = yield* initializeIdentity(client);
              yield* Effect.promise(() =>
                createObjectFactory(
                  defaultSpace.db,
                  generator,
                )([
                  { type: Organization.Organization, count: 20 },
                  { type: Person.Person, count: 30 },
                  { type: Pipeline.Pipeline, count: 10 },
                ]),
              );
              yield* Effect.promise(() =>
                createRelationFactory(
                  defaultSpace.db,
                  generator,
                )([{ type: HasRelationship.HasRelationship, count: 20, data: { kind: 'friend' } }]),
              );
              yield* Effect.promise(() => defaultSpace.db.flush({ indexes: true }));
            }),
        }),
      ],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof CanvasForceGraph>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
